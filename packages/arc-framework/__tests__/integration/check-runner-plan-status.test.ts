/** an adapter's answer counts only when it plainly says this plan has settled */
import { afterEach, expect, it, vi } from "vitest";
import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { isRunnerPlanSettled } from "../../src/lib/checks/runner/plan-status.js";
import { removeGitBackedDirs } from "../helpers/temp-repo.js";
import { timeLimit, unscaledTimeLimit } from "../helpers/time-limit.js";

const planId = "0b6d4a52-3f1c-4a7e-9d55-6b1f0c2e7a11";
const directories: string[] = [];
afterEach(async () => {
  vi.restoreAllMocks();
  await removeGitBackedDirs(directories.splice(0));
});

async function ask(script: string, options: { signal?: AbortSignal; timeoutMs?: number } = {}): Promise<{ settled: boolean; cwd: string }> {
  const cwd = await mkdtemp(join(tmpdir(), "arc-plan-status-"));
  directories.push(cwd);
  const adapter = join(cwd, "adapter.cjs");
  await writeFile(adapter, script);
  const settled = await isRunnerPlanSettled({ argv: [process.execPath, adapter, "--profile", "x"], planId, cwd,
    signal: options.signal ?? new AbortController().signal, ...(options.timeoutMs === undefined ? {} : { timeoutMs: options.timeoutMs }) });
  return { settled, cwd };
}

const answer = (value: unknown, exitCode = 0) => `process.stdout.write(${JSON.stringify(JSON.stringify(value))}+"\\n");process.exitCode=${exitCode};`;

it("accepts a settled answer, adding the question to the configured command", async () => {
  const { settled, cwd } = await ask(`require("node:fs").writeFileSync("asked",JSON.stringify(process.argv.slice(2)));`
    + answer({ planId, status: "settled", workers: [] }));
  expect(settled).toBe(true);
  expect(JSON.parse(await readFile(join(cwd, "asked"), "utf8"))).toEqual(["--profile", "x", "--inspect", planId]);
});

it("sends no signal once the adapter has answered, since its process number may belong to another program", async () => {
  const controller = new AbortController();
  const kill = vi.spyOn(process, "kill");
  expect((await ask(answer({ planId, status: "settled" }), { signal: controller.signal })).settled).toBe(true);
  controller.abort();
  await new Promise(resolve => { setTimeout(resolve, 50); });
  expect(kill).not.toHaveBeenCalled();
});

it.each([
  ["active", answer({ planId, status: "active" }, 1)],
  ["unknown", answer({ planId, status: "unknown" }, 2)],
  ["settled with a failing exit", answer({ planId, status: "settled" }, 1)],
  ["settled for another plan", answer({ planId: "5f7b3b7e-59c5-4f0e-8f0a-2f0f6b7f4c22", status: "settled" })],
  ["no JSON", `process.stdout.write("settled\\n");`],
  ["nothing, from an adapter that starts a conversation instead", `process.stdin.on("end",()=>process.exit(0)).resume();`],
])("does not accept %s", async (_name, script) => {
  expect((await ask(script)).settled).toBe(false);
});

it("does not accept an adapter that cannot start", async () => {
  await expect(isRunnerPlanSettled({ argv: [join(tmpdir(), "no-such-adapter")], planId, cwd: tmpdir(),
    signal: new AbortController().signal })).resolves.toBe(false);
});

it("gives up on an adapter that does not answer in time", async () => {
  const started = Date.now();
  // eslint-disable-next-line arc/time-limit-class -- the case checks that the question gives up at this limit
  expect((await ask(`setInterval(()=>{},1000);`, { timeoutMs: unscaledTimeLimit(300) })).settled).toBe(false);
  expect(Date.now() - started).toBeLessThan(10_000);
});

it("drops the question at once when its command is ready to finish, along with any process the adapter started", async () => {
  const controller = new AbortController();
  const cwd = await mkdtemp(join(tmpdir(), "arc-plan-status-"));
  directories.push(cwd);
  const adapter = join(cwd, "adapter.cjs");
  await writeFile(adapter, `const child=require("node:child_process").spawn(process.execPath,["-e","setInterval(()=>{},1000)"],{stdio:"inherit"});
require("node:fs").writeFileSync("started.tmp",JSON.stringify([process.pid,child.pid]));require("node:fs").renameSync("started.tmp","started");setInterval(()=>{},1000);`);
  // Windows ends a Node process's children along with it, but not those of a command wrapper
  await writeFile(join(cwd, "adapter.cmd"), `@"${process.execPath}" "%~dp0adapter.cjs" %*\r\n`);
  const argv = process.platform === "win32" ? [process.env.ComSpec ?? "cmd.exe", "/d", "/c", "adapter.cmd"] : [process.execPath, adapter];
  const question = isRunnerPlanSettled({ argv, planId, cwd, signal: controller.signal });
  let started: number[] = [];
  const running = () => started.filter(pid => { try { return process.kill(pid, 0); } catch { return false; } });
  try {
    await expect.poll(() => readFile(join(cwd, "started"), "utf8").catch(() => ""), { timeout: timeLimit("derived12975ms") }).not.toBe("");
    started = JSON.parse(await readFile(join(cwd, "started"), "utf8")) as number[];
    controller.abort();
    await expect(question).resolves.toBe(false);
    await expect.poll(running, { timeout: timeLimit("derived5767ms") }).toEqual([]);
  } finally {
    controller.abort();
    for (const pid of running()) process.kill(pid, "SIGKILL");
  }
}, timeLimit("derived43790ms"));
