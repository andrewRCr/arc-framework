/** CLI-absence fixtures retain utilities while excluding ambient ARC installations. */
import { execFile } from "node:child_process";
import { chmod, mkdir, mkdtemp, readlink, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { promisify } from "node:util";
import { execa } from "execa";
import { afterEach, expect, it } from "vitest";
import { execaWithTimeLimit } from "../helpers/execa-with-time-limit.js";
import { restrictedGitPath } from "../helpers/restricted-git-path.js";
import { timeLimit } from "../helpers/time-limit.js";

const execute = promisify(execFile);
const roots: string[] = [];
afterEach(async () => { await Promise.all(roots.splice(0).map(root => rm(root, { recursive: true, force: true }))); });

it.skipIf(process.platform === "win32")("excludes arc installed alongside the selected Git executable", async () => {
  const root = await mkdtemp(join(tmpdir(), "arc-cli-absence-"));
  roots.push(root);
  const tools = join(root, "ambient");
  await mkdir(tools);
  for (const name of ["git", "arc"]) {
    await writeFile(join(tools, name), `#!/bin/sh\nprintf '%s\\n' 'fixture-${name}'\n`);
    await chmod(join(tools, name), 0o755);
  }
  const previous = process.env.PATH;
  let path: string;
  try {
    process.env.PATH = `${tools}${delimiter}${previous ?? ""}`;
    path = await restrictedGitPath(root);
  } finally {
    process.env.PATH = previous;
  }
  const env: NodeJS.ProcessEnv = { ...process.env, PATH: path, NO_COLOR: "1" };
  delete env.FORCE_COLOR;
  const result = await execute("bash", ["-c", "git; if command -v arc; then arc; exit 1; fi"], { env });
  expect(result.stdout).toBe("fixture-git\n");
  expect(result.stderr).toBe("");
});

it("starts each linked program with only the returned directory on PATH", async () => {
  const root = await mkdtemp(join(tmpdir(), "arc-cli-absence-"));
  roots.push(root);
  const bin = await restrictedGitPath(root);
  await writeFile(join(root, "input.txt"), "x\n");
  // each invocation exits 0 wherever the program starts, so any other exit says it did not
  const invocations: Record<string, string[]> = {
    git: ["--version"], bash: ["-c", ":"], sh: ["-c", ":"], env: [], awk: ["BEGIN { exit 0 }"], cat: ["input.txt"],
    dirname: ["a/b"], basename: ["a/b"], cut: ["-c", "1", "input.txt"], grep: ["x", "input.txt"],
    head: ["-n", "1", "input.txt"], sed: ["-n", "p", "input.txt"], sort: ["input.txt"],
    comm: ["input.txt", "input.txt"], wc: ["-l", "input.txt"], tr: ["x", "y"], node: ["-e", ""],
  };
  const failures: Record<string, string> = {};
  for (const [name, args] of Object.entries(invocations)) {
    const result = await execaWithTimeLimit(name, args, {
      cwd: root, env: { ...process.env, PATH: bin }, stdin: "ignore", reject: false, timeout: timeLimit("derived12975ms"),
    });
    if (result.exitCode !== 0) {
      const link = join(bin, process.platform === "win32" ? `${name}.exe` : name);
      failures[name] = `${await readlink(link).catch(() => link)} exited ${result.exitCode}: ${result.stderr || result.message}`;
    }
  }
  expect(failures).toEqual({});
});

it("pushes to a local repository with only the returned directory on PATH", async () => {
  const root = await mkdtemp(join(tmpdir(), "arc-cli-absence-"));
  roots.push(root);
  const bin = await restrictedGitPath(root);
  const origin = join(root, "origin.git");
  const work = join(root, "work");
  await execute("git", ["init", "--bare", "-b", "main", origin]);
  await execute("git", ["init", "-b", "main", work]);
  await writeFile(join(work, "file.txt"), "x\n");
  const env = { ...process.env, PATH: bin, GIT_AUTHOR_NAME: "Test", GIT_AUTHOR_EMAIL: "test@test.com",
    GIT_COMMITTER_NAME: "Test", GIT_COMMITTER_EMAIL: "test@test.com" };
  await execa("git", ["add", "file.txt"], { cwd: work, env });
  await execa("git", ["commit", "-m", "first"], { cwd: work, env });

  const push = await execaWithTimeLimit("git", ["push", origin, "main"], { cwd: work, env, reject: false, timeout: timeLimit("derived12975ms") });

  expect(push.exitCode, push.stderr).toBe(0);
});
