/** a later routed check removes the captured copies a killed command left, once nothing can use them */
import { afterEach, expect, it } from "vitest";
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { createDeclaredCheckRepository } from "../fixtures/checks/repository.js";
import { createRunnerMachineHome } from "../fixtures/checks/runner-machine.js";
import { startRunnerCli, type RunnerCli } from "../fixtures/checks/runner-cli.js";
import { runArc } from "./helpers.js";
import { removeGitBackedDirs } from "../helpers/temp-repo.js";
import { timeLimit } from "../helpers/time-limit.js";

const directories: string[] = [];
const example = fileURLToPath(new URL("../../examples/check-runner/local.mjs", import.meta.url));
const linux = it.runIf(process.platform === "linux");
afterEach(async () => { await removeGitBackedDirs(directories.splice(0)); });

interface Setup { root: string; home: string; captures: string; started: string; environment: NodeJS.ProcessEnv }

/** one repository and machine whose captured copies land in a temporary folder of their own */
async function setup(options: { command: string; files?: number; runtime?: string }): Promise<Setup> {
  const machine = await createRunnerMachineHome(directories, [process.execPath]);
  const captures = join(machine.home, "captures");
  const started = join(machine.home, "started");
  await mkdir(captures, { mode: 0o700 });
  // the adapter's own arguments come first, so a status question is appended after them
  await writeFile(join(machine.home, ".arc/config.yml"), JSON.stringify({ "checks.runner":
    [process.execPath, example, "--known-node-runtime", "--state-root", join(machine.home, "state")] }));
  const root = await createDeclaredCheckRepository({
    held: { runner: true, command: [process.execPath, "-e", options.command.replaceAll("STARTED", JSON.stringify(started))],
      ...(options.runtime === undefined ? {} : { runtime_inputs: [[process.execPath, "-e", options.runtime.replaceAll("STARTED", JSON.stringify(started))]] }) },
    quick: { runner: true, command: [process.execPath, "-e", "process.exit(0)"] },
  });
  directories.push(root);
  if (options.files !== undefined) {
    await mkdir(join(root, "many"));
    await Promise.all(Array.from({ length: options.files }, (_, index) => writeFile(join(root, "many", `${index}.txt`), `${index}\n`)));
  }
  return { root, home: machine.home, captures, started, environment: { ...machine.environment, TMPDIR: captures } };
}

const copies = async (at: Setup) => (await readdir(at.captures)).filter(name => name.startsWith("arc-check-source-"));
/** ARC labels its copy before capturing anything into it, and leaves one without a label alone */
const labelled = async (at: Setup) => (await Promise.all((await copies(at)).map(name =>
  readFile(join(at.captures, name, "capture-owner.json"), "utf8").catch(() => "")))).some(label => label.endsWith("}"));
const start = (at: Setup, id: string) => startRunnerCli(at.root, at.environment, ["check", "run", id, "--json"]);

async function until(cli: RunnerCli, ready: () => Promise<boolean>): Promise<void> {
  await expect.poll(async () => {
    if (cli.closed) throw new Error(`CLI exited early: ${cli.diagnostics}`);
    return await ready();
  }, { timeout: timeLimit("derived19462ms"), interval: 5 }).toBe(true);
}

/** end a check with no chance to clean up once it is ready, or when it never gets there */
async function killOnce(cli: RunnerCli, ready: () => Promise<boolean>): Promise<void> {
  try { await until(cli, ready); }
  finally {
    if (!cli.closed) cli.interrupt("SIGKILL");
    await cli.completed;
  }
}

async function expectNextCheckToClear(at: Setup): Promise<void> {
  expect(await copies(at)).not.toEqual([]);
  // the adapter outlives its command until it has stopped its own work, so an early question can still find it active
  await expect.poll(async () => {
    const result = await runArc(["check", "run", "quick", "--json", "--force"], at.root, { env: at.environment });
    expect(result.exitCode, result.stdout + result.stderr).toBe(0);
    return await copies(at);
  }, { timeout: timeLimit("derived29193ms"), interval: 250 }).toEqual([]);
}

const holding = `require('node:fs').writeFileSync(STARTED,'started');setInterval(()=>undefined,1000);`;
const exists = (path: string) => readFile(path).then(() => true, () => false);

linux("after a hard kill while a check runs", async () => {
  const at = await setup({ command: holding });
  await killOnce(start(at, "held"), () => exists(at.started));
  await expectNextCheckToClear(at);
}, 60_000);

linux("after a hard kill while the adapter prepares", async () => {
  const at = await setup({ command: "process.exit(0)", runtime: holding });
  await killOnce(start(at, "held"), () => exists(at.started));
  await expectNextCheckToClear(at);
}, 60_000);

linux("after a hard kill while its source is captured", async () => {
  const at = await setup({ command: "process.exit(0)", files: 3000 });
  await killOnce(start(at, "held"), () => labelled(at));
  await expect(readdir(join(at.home, "state"))).rejects.toMatchObject({ code: "ENOENT" });
  await expectNextCheckToClear(at);
}, 60_000);

linux("but leaves the copy of a check that is still running", async () => {
  const at = await setup({ command: holding });
  const cli = start(at, "held");
  try {
    await until(cli, () => exists(at.started));
    const live = await copies(at);
    const result = await runArc(["check", "run", "quick", "--json", "--force"], at.root, { env: at.environment });
    expect(result.exitCode, result.stdout + result.stderr).toBe(0);
    expect(await copies(at)).toEqual(live);
  } finally {
    cli.interrupt("SIGTERM");
    await cli.completed;
  }
  expect(await copies(at)).toEqual([]);
}, 60_000);
