/** read denial and its restoration on fixture paths, through each platform's own access control */
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";

import { NESTED_CALL_LIMIT } from "../../helpers/call-limit.js";
import { denyRead, placeReadDenial } from "../../helpers/deny-read.js";
import { execFileWithTimeLimit } from "../../helpers/exec-file-with-time-limit.js";
import { expectedRejection } from "../../helpers/expected-rejection.js";

const refused = process.platform === "win32" ? "EPERM" : "EACCES";
const roots: string[] = [];
const restores: Array<() => Promise<void>> = [];

afterEach(async () => {
  for (const restore of restores.splice(0).reverse()) await restore();
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});

async function fixture(): Promise<{ file: string; directory: string; child: string }> {
  const root = await mkdtemp(join(tmpdir(), "arc-deny-read-"));
  roots.push(root);
  const directory = join(root, "records");
  await mkdir(directory);
  const child = join(directory, "child.md");
  const file = join(root, "record.md");
  await Promise.all([writeFile(child, "child\n"), writeFile(file, "record\n")]);
  return { file, directory, child };
}

// a mode does not deny root its reads, so the denial cannot be observed there
describe.skipIf(process.getuid?.() === 0)("denyRead", () => {
  it("refuses reads of a denied file, which can still be deleted and then needs no restoring", async () => {
    const { file } = await fixture();
    const restore = await denyRead(file);

    await expect(readFile(file, "utf8")).rejects.toMatchObject({ code: refused });
    await rm(file);
    await expect(readFile(file, "utf8")).rejects.toMatchObject({ code: "ENOENT" });
    await expect(restore()).resolves.toBeUndefined();
  });

  it("refuses listing a denied directory and reading its children", async () => {
    const { directory, child } = await fixture();
    restores.push(await denyRead(directory));

    await expect(readdir(directory)).rejects.toMatchObject({ code: refused });
    await expect(readFile(child, "utf8")).rejects.toMatchObject({ code: refused });
  });

  it("returns every access when each denial is restored", async () => {
    const { file, directory, child } = await fixture();
    const restoreFile = await denyRead(file);
    const restoreDirectory = await denyRead(directory);

    await restoreFile();
    await restoreDirectory();

    expect(await readFile(file, "utf8")).toBe("record\n");
    expect(await readdir(directory)).toEqual(["child.md"]);
    expect(await readFile(child, "utf8")).toBe("child\n");
  });
});

// the cases above skip where this process reads past a denial, so a program that opens files plainly shows it is there
it.runIf(process.platform === "win32")("refuses an ordinary program a denied file and a denied directory's children", async () => {
  const { file, directory, child } = await fixture();
  const type = (path: string) => execFileWithTimeLimit("cmd", ["/d", "/c", "type", path], { timeout: 10_000 });
  await expect(type(file)).resolves.toMatchObject({ stdout: expect.stringContaining("record") });
  restores.push(await placeReadDenial(file), await placeReadDenial(directory));

  expect(await expectedRejection(type(file))).toMatchObject({ code: 1 });
  expect(await expectedRejection(type(child))).toMatchObject({ code: 1 });
});

// a case cut at its limit can ask for a denial later, from its abandoned continuation, while another case runs
it("rejects a denial that finishes after its case was cut and skips no other case", async () => {
  const root = await mkdtemp(join(tmpdir(), "arc-deny-read-late-"));
  roots.push(root);
  const helper = fileURLToPath(new URL("../../helpers/deny-read.ts", import.meta.url)).split(sep).join("/");
  await writeFile(join(root, "record.md"), "record\n");
  await writeFile(join(root, "vitest.config.mjs"),
    'export default { test: { include: ["late.test.mjs"], reporters: ["json"], outputFile: "report.json" } };\n');
  await writeFile(join(root, "late.test.mjs"), `
import { it, vi } from "vitest";
import { denyRead } from ${JSON.stringify(helper)};

// no icacls runs, so nothing is denied and every denial takes the read-past path; a restore waits for its release
const icacls = vi.hoisted(() => {
  let release = () => {};
  const released = new Promise((resolve) => { release = resolve; });
  return { restoring: () => {}, release, released };
});
vi.mock("node:child_process", async (importOriginal) => {
  const { promisify } = await import("node:util");
  const actual = await importOriginal();
  return { ...actual, execFile: Object.assign(actual.execFile.bind(undefined), {
    [promisify.custom]: async (_file, args) => {
      if (args.includes("/remove:d")) { icacls.restoring(); await icacls.released; }
      return { stdout: "", stderr: "" };
    },
  }) };
});

const file = ${JSON.stringify(join(root, "record.md"))};
const platform = Object.getOwnPropertyDescriptor(process, "platform");
const asWindows = () => Object.defineProperty(process, "platform", { value: "win32" });
const asItself = () => Object.defineProperty(process, "platform", platform);
// each cut case's denial, settled to what it rejected with
const late = [];
let resume = () => {};
const resumed = new Promise((resolve) => { resume = resolve; });

it("is cut at its limit before it asks for a denial", async () => {
  const denial = resumed.then(() => denyRead(file));
  late.push(denial.catch((error) => error));
  await denial;
}, 1_000);

it("is cut at its limit while its restore is held", async () => {
  const restoring = new Promise((resolve) => { icacls.restoring = resolve; });
  asWindows();
  const denial = denyRead(file);
  late.push(denial.catch((error) => error));
  try { await restoring; } finally { asItself(); }
  await denial;
}, 1_000);

it("passes while both late denials finish", async ({ task }) => {
  icacls.release();
  asWindows();
  try {
    resume();
    task.meta.late = (await Promise.all(late)).map((error) => error.message);
  } finally { asItself(); }
});
`);
  const vitest = fileURLToPath(new URL("../vitest.mjs", import.meta.resolve("vitest/node")));
  const run = await expectedRejection(execFileWithTimeLimit(process.execPath, [vitest, "run"],
    { cwd: root, timeout: NESTED_CALL_LIMIT })) as { code?: number; stderr?: string };
  expect(run.code, run.stderr).toBe(1);

  const report = JSON.parse(await readFile(join(root, "report.json"), "utf8")) as {
    testResults: Array<{ assertionResults: unknown[] }>;
  };
  const readsPast = expect.stringContaining("reads past a Windows read denial");
  expect(report.testResults[0]?.assertionResults).toMatchObject([
    { title: "is cut at its limit before it asks for a denial", status: "failed" },
    { title: "is cut at its limit while its restore is held", status: "failed" },
    { title: "passes while both late denials finish", status: "passed", meta: { late: [readsPast, readsPast] } },
  ]);
}, 2 * NESTED_CALL_LIMIT);
