import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { delimiter, isAbsolute, join, sep } from "node:path";

import { execa } from "execa";
import { beforeEach, expect, it } from "vitest";

import { resolveRealProgram, writeFakeProgram } from "../../helpers/fake-program.js";

const basePath = process.env.PATH ?? "";
let directory: string;

beforeEach(async ({ onTestFinished }) => {
  directory = await mkdtemp(join(tmpdir(), "arc fake program "));
  onTestFinished(async () => { await rm(directory, { recursive: true, force: true }); });
});

it.each([
  ["shell", "printf '%s\\n' 'fake shell'"],
  ["node", 'console.log("fake node");'],
] as const)("runs a %s body through the returned PATH", async (runtime, body) => {
  const PATH = await writeFakeProgram(directory, "arc-fake-tool", { runtime, body, basePath });

  expect(PATH).toBe([directory, basePath].join(delimiter));
  const { stdout } = await execa("arc-fake-tool", { env: { PATH } });
  expect(stdout).toBe(`fake ${runtime}`);
});

it.each([
  ["shell", `printf '<%s>\\n' "$@"`],
  ["node", 'for (const arg of process.argv.slice(2)) console.log(`<${arg}>`);'],
] as const)("preserves arguments through a %s body", async (runtime, body) => {
  const PATH = await writeFakeProgram(directory, "arc-fake-tool", { runtime, body, basePath });
  const args = ["with spaces", `double" and single' quotes`, "%PATH%", "&|^"];

  const { stdout } = await execa("arc-fake-tool", args, { env: { PATH } });
  expect(stdout.split(/\r?\n/u)).toEqual(args.map(arg => `<${arg}>`));
});

it("delegates to the real Git by absolute path", async () => {
  const git = resolveRealProgram("git", basePath);
  expect(isAbsolute(git)).toBe(true);
  const { stdout: version } = await execa(git, ["--version"]);
  const shellPath = git.split(sep).join("/").replaceAll("'", `'"'"'`);
  const PATH = await writeFakeProgram(directory, "git", {
    runtime: "shell",
    basePath,
    body: `printf '%s\\n' 'delegating to Git'\nexec '${shellPath}' "$@"`,
  });

  const { stdout } = await execa("git", ["--version"], { env: { PATH } });
  expect(stdout.split(/\r?\n/u)).toEqual(["delegating to Git", version]);
});
