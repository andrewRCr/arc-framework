/** where `git push origin <branch>` sends a branch, as read from Git's settings and as Git's own dry run reports it */
import { afterEach, expect, it, vi } from "vitest";
import { appendFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { readPushTarget } from "../../src/lib/git/push-worktree.js";
import { createGitExec } from "../../src/lib/io-context.js";
import { cleanupTempDir, createTempRepo } from "../helpers/integration.js";
import { timeLimit } from "../helpers/time-limit.js";

const exec = createGitExec(), start = process.cwd();
let repo: string | undefined;
afterEach(async () => {
  vi.unstubAllEnvs();
  process.chdir(start);
  if (repo !== undefined) await cleanupTempDir(repo);
  repo = undefined;
});

/** a repository on `topic`, one commit ahead of the `main` it tracks on origin, with these lines added to its Git settings */
async function setup(settings: string): Promise<string> {
  const cwd = repo = await createTempRepo("arc-push-target-");
  const git = (...args: string[]) => exec("git", ["-c", "core.hooksPath=/dev/null", ...args], { cwd });
  await git("commit", "--allow-empty", "-m", "start"); await git("branch", "-M", "main");
  await git("init", "--bare", ".git/origin.git"); await git("remote", "add", "origin", ".git/origin.git"); await git("push", "origin", "main");
  await git("switch", "-c", "topic", "--track", "origin/main"); await git("commit", "--allow-empty", "-m", "add work");
  await appendFile(join(cwd, ".git", "config"), settings);
  return cwd;
}

/** the branch that Git says a push of `topic`, given this name, would update */
async function dryRun(cwd?: string, pushed = "topic"): Promise<string | undefined> {
  const { stdout } = await exec("git", ["push", "--dry-run", "--porcelain", "origin", pushed], cwd === undefined ? undefined : { cwd });
  return /^[ +*=]\trefs\/heads\/topic:refs\/heads\/(\S+)/mu.exec(stdout)?.[1];
}

const upstream = "[push]\n default = upstream\n";
const mapped = (...mappings: string[]) => `[remote "origin"]\n${mappings.map((mapping) => ` push = ${mapping}\n`).join("")}`;

it.each([
  { name: "no push setting", settings: "", destination: "topic" },
  { name: "push.default set to upstream", settings: upstream, destination: "main" },
  { name: "push.default set to tracking, its older name", settings: "[push]\n default = tracking\n", destination: "main" },
  { name: "push.default set to upstream, then to current", settings: `${upstream}[push]\n default = current\n`, destination: "topic" },
  { name: "push.default set to upstream on a branch with two upstreams", settings: `${upstream}[branch "topic"]\n merge = refs/heads/other\n`, destination: "topic" },
  { name: "a mapping with both names in full", settings: mapped("refs/heads/topic:refs/heads/main"), destination: "main" },
  { name: "a mapping to a short name", settings: mapped("refs/heads/topic:main"), destination: "main" },
  { name: "a mapping to a partly written name", settings: mapped("+refs/heads/topic:heads/main"), destination: "main" },
  { name: "a mapping while plain pushes go to another remote", settings: `${mapped("refs/heads/topic:main")}[remote]\n pushDefault = fork\n`, destination: "main" },
  { name: "mappings from short names, which Git does not apply here", settings: mapped("topic:main", "HEAD:main"), destination: "topic" },
  { name: "a mapping of another branch", settings: mapped("refs/heads/top:refs/heads/main"), destination: "topic" },
  { name: "a pattern", settings: mapped("refs/heads/*:refs/heads/me/*"), destination: "me/topic" },
  { name: "a pattern that matches inside the name", settings: mapped("refs/heads/t*c:refs/heads/m*n"), destination: "mopin" },
  { name: "a pattern longer than the name", settings: mapped("refs/heads/topi*pic:refs/heads/main*"), destination: "topic" },
  { name: "two mappings that match", settings: mapped("refs/heads/*:refs/heads/me/*", "refs/heads/topic:refs/heads/main"), destination: "me/topic" },
  { name: "a mapping with no destination before one that has it", settings: mapped("refs/heads/topic", "refs/heads/topic:refs/heads/main"), destination: "main" },
  { name: "a mapping with no destination and push.default set to upstream", settings: mapped("refs/heads/topic") + upstream, destination: "main" },
])("reads where Git sends the branch: $name", async ({ settings, destination }) => {
  const cwd = await setup(settings);

  expect(await readPushTarget(exec, "topic", cwd)).toEqual({ branch: "topic", destination });
  expect(await dryRun(cwd)).toBe(destination);
}, timeLimit("derived43790ms"));

it("reads settings inherited from the environment only when the push would", async () => {
  const cwd = await setup("");
  vi.stubEnv("GIT_CONFIG_COUNT", "1"); vi.stubEnv("GIT_CONFIG_KEY_0", "push.default"); vi.stubEnv("GIT_CONFIG_VALUE_0", "upstream");
  process.chdir(cwd);

  expect(await readPushTarget(exec, "topic", cwd)).toEqual({ branch: "topic", destination: "topic" });
  expect(await dryRun(cwd)).toBe("topic");
  expect(await readPushTarget(exec, "topic")).toEqual({ branch: "topic", destination: "main" });
  expect(await dryRun()).toBe("main");
}, timeLimit("derived43790ms"));

it("reads the checkout's settings when GIT_CONFIG names another file, as the push does", async () => {
  const cwd = await setup(upstream), other = join(cwd, ".git", "other-config");
  await writeFile(other, ""); vi.stubEnv("GIT_CONFIG", other);
  process.chdir(cwd);

  expect(await readPushTarget(exec, "topic")).toEqual({ branch: "topic", destination: "main" });
  expect(await dryRun()).toBe("main");
}, timeLimit("derived43790ms"));

it("reads the branch it is given, checked out or not, and by the longer name a tag gives it", async () => {
  const cwd = await setup(upstream);
  await exec("git", ["switch", "-c", "other", "--no-track"], { cwd });
  expect(await readPushTarget(exec, "topic", cwd)).toEqual({ branch: "topic", destination: "main" });
  expect(await dryRun(cwd)).toBe("main");

  await exec("git", ["tag", "topic"], { cwd });
  expect(await readPushTarget(exec, "heads/topic", cwd)).toEqual({ branch: "topic", destination: "main" });
  expect(await dryRun(cwd, "heads/topic")).toBe("main");
}, timeLimit("derived43790ms"));

it("reports a Git setting that cannot be read", async () => {
  const cwd = await setup("[push\n");
  await expect(readPushTarget(exec, "topic", cwd)).rejects.toThrow("bad config");
}, timeLimit("derived43790ms"));
