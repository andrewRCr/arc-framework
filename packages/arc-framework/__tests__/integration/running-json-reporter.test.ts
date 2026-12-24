/** the JSON report a test run keeps up to date, read while and after real Vitest runs */
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { execa } from "execa";
import { afterEach, expect, it, vi } from "vitest";
import { NESTED_CALL_LIMIT } from "../helpers/call-limit.js";

const reporter = fileURLToPath(new URL("../../src/lib/running-json-reporter.ts", import.meta.url));
const vitest = join(createRequire(import.meta.url).resolve("vitest/package.json"), "../vitest.mjs");
const roots: string[] = [];
afterEach(async () => { await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true, maxRetries: 5 }))); });

async function project(files: Readonly<Record<string, string>>) {
  const root = await mkdtemp(join(tmpdir(), "arc-running-report-"));
  roots.push(root);
  for (const [name, body] of Object.entries(files)) await writeFile(join(root, name), body);
  // threads end with the process, so a killed run leaves no worker behind
  const run = () => execa(process.execPath, [vitest, "run", "--root", root, "--globals", "--pool=threads",
    `--reporter=${reporter}`, "--outputFile=report.json"], { reject: false, timeout: NESTED_CALL_LIMIT });
  const report = async (): Promise<unknown> => JSON.parse(await readFile(join(root, "report.json"), "utf8"));
  return { root, run, report };
}

it("keeps the finished files' results and names the rest when the run is killed", async () => {
  const { root, run, report } = await project({
    "quick.test.mjs": 'it("finishes", () => {});',
    "stuck.test.mjs": 'it("waits", () => new Promise(() => setInterval(() => {}, 1000)), 600_000);',
  });
  const running = run();
  const partial = { testResults: [{ name: expect.stringMatching(/quick\.test\.mjs$/u), status: "passed",
    assertionResults: [{ fullName: "finishes", status: "passed" }] }], unfinishedFiles: [expect.stringMatching(/stuck\.test\.mjs$/u)] };
  await vi.waitFor(async () => { expect(await report()).toMatchObject(partial); }, { timeout: NESTED_CALL_LIMIT, interval: 100 });
  running.kill("SIGKILL");
  await running;
  expect(await report()).toMatchObject(partial);
  expect((await readdir(root)).filter((name) => name.endsWith(".partial"))).toEqual([]);
}, NESTED_CALL_LIMIT * 2);

it("goes on after an update it could not write, and ends with a whole report", async () => {
  const { root, run, report } = await project({ "clears.test.mjs": `import { rmdirSync } from "node:fs";
    it("clears the way", () => { rmdirSync(new URL("report.json.partial", import.meta.url)); });` });
  // a directory where the update goes blocks the one made as the run starts
  await mkdir(join(root, "report.json.partial"));
  const { exitCode, stdout, stderr } = await run();
  expect(exitCode, stderr).toBe(0);
  expect(`${stdout}${stderr}`).toContain("Could not update the running report.");
  expect(await report()).toMatchObject({ success: true, numTotalTests: 1, unfinishedFiles: [] });
}, NESTED_CALL_LIMIT * 2);

it("ends with every file's results and none unfinished, whether or not a file failed", async () => {
  const { run, report } = await project({
    "passes.test.mjs": 'it("passes", () => {});',
    "fails.test.mjs": 'it("fails", () => { expect(1).toBe(2); });',
    "broken.test.mjs": 'throw new Error("never loads");',
  });
  expect((await run()).exitCode).toBe(1);
  const { testResults, ...rest } = await report() as { testResults: { name: string; status: string; message: string }[] };
  expect(rest).toMatchObject({ success: false, numTotalTests: 2, unfinishedFiles: [] });
  expect(testResults.map(({ name, status, message }) => [name.split("/").at(-1), status, message]).sort()).toEqual([
    ["broken.test.mjs", "failed", "never loads"], ["fails.test.mjs", "failed", ""], ["passes.test.mjs", "passed", ""],
  ]);
}, NESTED_CALL_LIMIT * 2);
