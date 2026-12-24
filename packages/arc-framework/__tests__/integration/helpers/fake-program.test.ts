import { chmod, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { delimiter, isAbsolute, join, sep } from "node:path";

import { execa } from "execa";
import { beforeEach, expect, it, vi } from "vitest";

import { hookCommand, resolveRealProgram, writeFakeProgram } from "../../helpers/fake-program.js";

vi.mock("execa", async (importOriginal) => {
  const actual = await importOriginal<typeof import("execa")>();
  return { ...actual, execa: vi.fn(actual.execa) };
});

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

it.each([
  ["shell", "printf '%s\\n' 'fake shell failed' >&2\nexit 3"],
  ["node", 'console.error("fake node failed");\nprocess.exitCode = 3;'],
] as const)("returns a %s body's standard error and nonzero exit code", async (runtime, body) => {
  const PATH = await writeFakeProgram(directory, "arc-fake-tool", { runtime, body, basePath });

  const { exitCode, stderr } = await execa("arc-fake-tool", { env: { PATH }, reject: false });
  expect({ exitCode, stderr }).toEqual({ exitCode: 3, stderr: `fake ${runtime} failed` });
});

it("puts a Windows shell fake's own shell directory last on its PATH and leaves a Node fake's wrapper alone", async () => {
  // Git elsewhere has no Windows layout to find sh.exe in, so the wrapper's Git root comes from here
  const gitRoot = join(directory, "Git");
  vi.mocked(execa).mockResolvedValueOnce({ stdout: join(gitRoot, "mingw64", "libexec", "git-core") } as never);
  const platform = Object.getOwnPropertyDescriptor(process, "platform");
  Object.defineProperty(process, "platform", { value: "win32" });
  try {
    await writeFakeProgram(directory, "arc-fake-shell", { runtime: "shell", body: "", basePath });
    await writeFakeProgram(directory, "arc-fake-node", { runtime: "node", body: "", basePath });
  } finally {
    if (platform) Object.defineProperty(process, "platform", platform);
  }

  const usrBin = join(gitRoot, "usr", "bin");
  expect(await readFile(join(directory, "arc-fake-shell.cmd"), "utf8"))
    .toBe(`@set "PATH=%PATH%;${usrBin}"\r\n@"${join(usrBin, "sh.exe")}" "%~dp0arc-fake-shell" %*\r\n`);
  expect(await readFile(join(directory, "arc-fake-node.cmd"), "utf8"))
    .toBe(`@"${process.execPath}" "%~dp0arc-fake-node" %*\r\n`);
});

// Git for Windows' default install puts only its cmd directory on PATH, which holds no POSIX tools
it.runIf(process.platform === "win32")("finds Git's POSIX tools for a shell body started without them on PATH", async () => {
  const system = process.env.SystemRoot ?? "C:\\Windows";
  await writeFakeProgram(directory, "arc-fake-tool", { runtime: "shell", body: "cat", basePath });
  const PATH = [directory, join(system, "System32"), system].join(delimiter);

  const { stdout } = await execa("arc-fake-tool", { env: { PATH }, input: "piped input" });
  expect(stdout).toBe("piped input");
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

it("starts an extensionless hook with its arguments and the tools it calls", async () => {
  const hook = join(directory, "commit-msg");
  await writeFile(hook, `#!/bin/sh\nprintf '<%s>\\n' "$@" | cat\n`);
  await chmod(hook, 0o755);
  const launch = await hookCommand(hook, ["message path with spaces.txt", "second"], process.env);

  const { stdout } = await execa(launch.file, launch.args, { env: launch.env });
  expect(stdout.split(/\r?\n/u)).toEqual(["<message path with spaces.txt>", "<second>"]);
});

it("starts a hook through Git's shell on Windows, keeping the caller's PATH key and putting Git's tools last", async () => {
  const gitRoot = join(directory, "Git");
  vi.mocked(execa).mockResolvedValueOnce({ stdout: join(gitRoot, "mingw64", "libexec", "git-core") } as never);
  const platform = Object.getOwnPropertyDescriptor(process, "platform");
  Object.defineProperty(process, "platform", { value: "win32" });
  let launch: Awaited<ReturnType<typeof hookCommand>>;
  try {
    launch = await hookCommand("hook", ["message"], { Path: basePath, NO_COLOR: "1" });
  } finally {
    if (platform) Object.defineProperty(process, "platform", platform);
  }

  const usrBin = join(gitRoot, "usr", "bin");
  expect(launch).toEqual({
    file: join(usrBin, "sh.exe"),
    args: ["hook", "message"],
    env: { Path: [basePath, usrBin].join(delimiter), NO_COLOR: "1" },
  });
});
