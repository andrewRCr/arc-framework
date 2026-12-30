/** the release commands and the commit hook under full protection, in Git setups that hide the base from a check of the branch's short name */
import { afterEach, describe, expect, it, vi } from "vitest";
import { execa } from "execa";
import { chmod, mkdir, readFile, symlink, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { runInit } from "../../src/commands/init.js";
import { handleReleaseCommit } from "../../src/handlers/release/commit-cli.js";
import { handleReleasePush } from "../../src/handlers/release/push-cli.js";
import { toForwardSlash } from "../../src/lib/fs.js";
import { CLI_PATH } from "../helpers/cli-spawn.js";
import { getArcTemplatePath, getInternalTemplatePath, loadRecipe } from "../helpers/init-temp-repo.js";
import { cleanupTempDir, createTempRepo, DEFAULT_PROMPTS, execFileAsync, makeIOContext } from "../helpers/integration.js";
import { makeInteractionContext } from "../helpers/interaction-context.js";
import { setupMultiClone, type MultiClone } from "../helpers/multi-clone.js";
import { restrictedGitPath } from "../helpers/restricted-git-path.js";
import { timeLimit } from "../helpers/time-limit.js";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../../../..");
const refusal = "Refused: branch-protection-violation (code 13)";
let harness: MultiClone | undefined, hookRepo: string | undefined;
afterEach(async () => {
  vi.restoreAllMocks();
  await harness?.cleanup(); harness = undefined;
  if (hookRepo !== undefined) await cleanupTempDir(hookRepo);
  hookRepo = undefined;
});

async function git(cwd: string, ...args: string[]): Promise<string> {
  return (await execFileAsync("git", ["-c", "core.hooksPath=/dev/null", ...args], { cwd })).stdout.trim();
}

/** run one release command in the checkout as the CLI does, and return its exit code and everything it wrote to stderr */
async function release(cwd: string, run: (context: ReturnType<typeof makeInteractionContext>) => Promise<void>): Promise<{ exitCode: number | string; text: string }> {
  const written: string[] = [], original = { cwd: process.cwd(), exitCode: process.exitCode };
  const stderr = vi.spyOn(process.stderr, "write").mockImplementation((chunk) => { written.push(String(chunk)); return true; });
  process.exitCode = undefined;
  process.chdir(cwd);
  try {
    await run(makeInteractionContext({ promptInputIsTTY: false, promptOutputIsTTY: false }));
    return { exitCode: process.exitCode ?? 0, text: written.join("") };
  } finally {
    stderr.mockRestore();
    process.chdir(original.cwd);
    process.exitCode = original.exitCode;
  }
}
const push = (cwd: string, ...args: string[]) => release(cwd, (context) => handleReleasePush({ args }, context));

/** clone A with ARC installed, its base protected and published, and the release commands allowed to commit and push */
async function setup(): Promise<{ cwd: string; published: string; remote: (branch: string) => Promise<string> }> {
  harness = await setupMultiClone({ cloneA: { config: { "arc.identity": "test-user", "arc.commitInterlock": "on-workflow", "arc.pushInterlock": "on-workflow" } } });
  const cwd = harness.cloneA;
  await runInit({ cwd, io: makeIOContext(cwd), templateDir: getArcTemplatePath(), internalTemplateDir: getInternalTemplatePath(),
    recipe: await loadRecipe(), prompts: DEFAULT_PROMPTS, identityResult: "test-user" });
  const config = join(cwd, ".arc", "system", "arc-config.yml"), text = await readFile(config, "utf8");
  await writeFile(config, text.replace(/^branch\.protection:.*$/mu, "branch.protection: full"));
  await git(cwd, "add", "."); await git(cwd, "commit", "-m", "install arc"); await git(cwd, "push", "origin", "main");
  await mkdir(join(cwd, ".git", "no-hooks")); await git(cwd, "config", "core.hooksPath", ".git/no-hooks");
  return { cwd, published: await git(cwd, "rev-parse", "HEAD"),
    remote: async (branch) => (await git(cwd, "ls-remote", "origin", `refs/heads/${branch}`)).split("\t")[0] ?? "" };
}

it("refuses to push the base when a tag shares its name, and pushes the same work from a feature branch", async () => {
  const { cwd, published, remote } = await setup();
  await git(cwd, "commit", "--allow-empty", "-m", "add work"); await git(cwd, "tag", "main");

  const refused = await push(cwd);

  expect(refused).toMatchObject({ exitCode: 13, text: expect.stringContaining(refusal) as string });
  expect(refused.text).toContain("Operation targets `main`");
  expect(refused.text).toContain("Run `git switch -c <name>` to move the work to a branch of its own, then open a pull request.");
  expect(await remote("main")).toBe(published);

  await git(cwd, "switch", "-c", "topic");
  const pushed = await push(cwd);
  expect(pushed.exitCode, pushed.text).toBe(0);
  expect(await remote("topic")).toBe(await git(cwd, "rev-parse", "HEAD"));
  expect(await remote("main")).toBe(published);
}, timeLimit("derived65685ms"));

it.each([
  { name: "push.default set to upstream", config: ["push.default", "upstream"] },
  { name: "a push mapping", config: ["remote.origin.push", "refs/heads/topic:refs/heads/main"] },
])("refuses to push another branch that Git sends to the base, and names a push that works: $name", async ({ config }) => {
  const { cwd, published, remote } = await setup();
  await git(cwd, "config", ...config);
  await git(cwd, "switch", "-c", "topic", "--track", "origin/main"); await git(cwd, "commit", "--allow-empty", "-m", "add work");

  const refused = await push(cwd, "origin", "topic");

  expect(refused).toMatchObject({ exitCode: 13, text: expect.stringContaining(refusal) as string });
  expect(await remote("main")).toBe(published);
  const command = /Git is set to push `topic` to `main`, which is the protected base.*\nRun `git (push -u origin \S+)`/u.exec(refused.text)?.[1];
  await git(cwd, "tag", "topic");
  await git(cwd, ...(command ?? "").split(" "));
  expect(await remote("topic")).toBe(await git(cwd, "rev-parse", "HEAD"));
  expect(await remote("main")).toBe(published);
}, timeLimit("derived65685ms"));

it("refuses to commit on the base when a tag shares its name, and commits the same change on a feature branch", async () => {
  const { cwd, published } = await setup();
  await git(cwd, "tag", "main"); await writeFile(join(cwd, "work.txt"), "work\n"); await git(cwd, "add", "work.txt");
  const commit = () => release(cwd, (context) => handleReleaseCommit({ args: ["-m", "feat: add work", "-m", "Context: standalone (maintenance)"] }, context));

  expect(await commit()).toMatchObject({ exitCode: 13, text: expect.stringContaining(refusal) as string });
  expect(await git(cwd, "rev-parse", "HEAD")).toBe(published);

  await git(cwd, "switch", "-c", "topic");
  const committed = await commit();
  expect(committed.exitCode, committed.text).toBe(0);
  expect(await git(cwd, "rev-parse", "HEAD~1")).toBe(published);
}, timeLimit("derived65685ms"));

describe.each([".arc/system/.internal/githooks", "packages/arc-framework/arc/system/.internal/githooks"])("the commit hook in %s", (hooks) => {
  it("blocks a commit on the base when a tag shares its name, and allows one on a feature branch or a detached HEAD", async () => {
    const cwd = hookRepo = await createTempRepo("arc-pre-commit-base-");
    await mkdir(join(cwd, ".arc", "system"), { recursive: true });
    await writeFile(join(cwd, ".arc", "system", "arc-config.yml"), "hooks.pre_commit: enabled\nbranch.base: main\nbranch.protection: full\n");
    await git(cwd, "commit", "--allow-empty", "-m", "start"); await git(cwd, "branch", "-M", "main"); await git(cwd, "tag", "main");
    const bin = await restrictedGitPath(cwd);
    await symlink(CLI_PATH, join(bin, "arc"));
    // the hook files are not executable, so Git starts them through a launcher
    const launcher = join(cwd, ".git", "launch", "pre-commit"); await mkdir(dirname(launcher));
    await writeFile(launcher, `#!/bin/sh\nbash '${toForwardSlash(resolve(repoRoot, hooks, "pre-commit"))}'\n`); await chmod(launcher, 0o755);
    const start = await git(cwd, "rev-parse", "HEAD");
    const commit = () => execa("git", ["-c", "core.hooksPath=.git/launch", "commit", "--allow-empty", "-m", "feat: add work"], { cwd, env: { ...process.env, PATH: bin, FORCE_COLOR: undefined, NO_COLOR: "1" }, reject: false, all: true });

    const refused = await commit();
    expect(refused.exitCode, refused.all).toBe(1);
    expect(refused.all).toContain("Direct commits to main blocked");
    expect(await git(cwd, "rev-parse", "HEAD")).toBe(start);

    await git(cwd, "switch", "-c", "topic");
    const onBranch = await commit();
    expect(onBranch.exitCode, onBranch.all).toBe(0);
    await git(cwd, "switch", "--detach");
    const detached = await commit();
    expect(detached.exitCode, detached.all).toBe(0);
    expect(detached.all).toContain("Committing in detached HEAD state");
  }, timeLimit("derived65685ms"));
});
