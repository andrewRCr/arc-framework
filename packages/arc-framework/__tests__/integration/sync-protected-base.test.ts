/** `arc sync` on the base branch against a real remote: full protection keeps its commits local, and state still syncs */
import { afterEach, expect, it } from "vitest";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { createStoreCommandPorts } from "../../src/commands/store-ports.js";
import { runStorePersonal } from "../../src/lib/store/personal-command.js";
import { runInit } from "../../src/commands/init.js";
import { handleSync } from "../../src/handlers/sync.js";
import { createStore } from "../../src/lib/store/create.js";
import { createDefaultStorePorts } from "../../src/lib/store/default-store-ports.js";
import { recordReferences } from "../../src/lib/store/identity.js";
import { getArcTemplatePath, getInternalTemplatePath, loadRecipe } from "../helpers/init-temp-repo.js";
import { DEFAULT_PROMPTS, execFileAsync, makeIOContext } from "../helpers/integration.js";
import { makeInteractionContext } from "../helpers/interaction-context.js";
import { setupMultiClone, type MultiClone } from "../helpers/multi-clone.js";
import { success } from "../helpers/store/suite-tools.js";
import { makeCapturingSyncOutput } from "../helpers/sync-output.js";
import { timeLimit } from "../helpers/time-limit.js";

let harness: MultiClone | undefined;
afterEach(async () => { await harness?.cleanup(); harness = undefined; });

async function git(cwd: string, ...args: string[]): Promise<string> {
  return (await execFileAsync("git", ["-c", "core.hooksPath=/dev/null", ...args], { cwd })).stdout.trim();
}

async function sync(cwd: string): Promise<{ exitCode: number | string; text: string }> {
  const { output, stderr } = makeCapturingSyncOutput();
  const original = { cwd: process.cwd(), exitCode: process.exitCode };
  process.exitCode = undefined;
  process.chdir(cwd);
  try {
    await handleSync({}, output, makeInteractionContext({ promptInputIsTTY: false, promptOutputIsTTY: false }),
      createStore(createDefaultStorePorts({ checkoutRoot: cwd })));
    return { exitCode: process.exitCode ?? 0, text: stderr.join("\n") };
  } finally {
    process.chdir(original.cwd);
    process.exitCode = original.exitCode;
  }
}

/** clone A with ARC installed under the given protection, its base published, and pushes released on sync */
async function setup(protection: "full" | "partial"): Promise<{ cwd: string; published: string; remote: (ref: string) => Promise<string> }> {
  harness = await setupMultiClone({ cloneA: { config: { "arc.identity": "test-user", "arc.pushInterlock": "on-sync" } } });
  const cwd = harness.cloneA;
  await runInit({ cwd, io: makeIOContext(cwd), templateDir: getArcTemplatePath(), internalTemplateDir: getInternalTemplatePath(),
    recipe: await loadRecipe(), prompts: DEFAULT_PROMPTS, identityResult: "test-user" });
  const config = join(cwd, ".arc", "system", "arc-config.yml"), text = await readFile(config, "utf8");
  await writeFile(config, text.replace(/^branch\.protection:.*$/mu, `branch.protection: ${protection}`));
  await git(cwd, "add", "."); await git(cwd, "commit", "-m", "install arc"); await git(cwd, "push", "origin", "main");
  expect(await runStorePersonal(createStoreCommandPorts(cwd), { choice: "publish", to: harness.origin })).toMatchObject({ status: "ok" });
  return { cwd, published: await git(cwd, "rev-parse", "HEAD"),
    remote: async (ref) => (await git(cwd, "ls-remote", "origin", ref)).split("\t")[0] ?? "" };
}

it.each(["full", "partial"] as const)("handles a merged local commit on the base under %s protection", async (protection) => {
  const { cwd, published, remote } = await setup(protection);
  await git(cwd, "switch", "-c", "topic"); await git(cwd, "commit", "--allow-empty", "-m", "add work");
  await git(cwd, "switch", "main"); await git(cwd, "merge", "--ff-only", "topic");
  const store = createStore(createDefaultStorePorts({ checkoutRoot: cwd }));
  success(await store.write({ action: "put", reference: recordReferences["personal/document"]({ type: "person", name: "test-user" } as never, "scratch/plan.md"),
    expected: null, content: "saved\n", provenance: { verb: "user", lifecycleAction: "save" } }));

  const synced = await sync(cwd);

  expect(synced.exitCode, synced.text).toBe(0);
  expect(await remote("refs/heads/main")).toBe(protection === "full" ? published : await git(cwd, "rev-parse", "HEAD"));
  expect(await remote("refs/arc/user/test-user/personal")).toBe(await git(cwd, "rev-parse", "refs/arc/user/test-user/personal"));
  if (protection === "partial") { expect(synced.text).not.toContain("protected"); return; }
  expect(synced.text).toContain("`main` is protected, so sync did not push its 1 unpushed commit(s).");

  await git(cwd, "switch", "-c", "add-work");
  const followed = await sync(cwd);
  expect(followed.exitCode, followed.text).toBe(0);
  expect(await remote("refs/heads/add-work")).toBe(await git(cwd, "rev-parse", "HEAD"));
  expect(await remote("refs/heads/main")).toBe(published);
}, timeLimit("derived65685ms"));

it.each([
  { name: "push.default set to upstream", config: ["push.default", "upstream"] },
  { name: "a push mapping", config: ["remote.origin.push", "refs/heads/topic:refs/heads/main"] },
])("leaves the protected base alone when Git sends another branch to it: $name", async ({ config }) => {
  const { cwd, published, remote } = await setup("full");
  await git(cwd, "config", ...config);
  await git(cwd, "switch", "-c", "topic", "--track", "origin/main"); await git(cwd, "commit", "--allow-empty", "-m", "add work");

  const synced = await sync(cwd);

  expect(synced.exitCode, synced.text).toBe(0);
  expect(await remote("refs/heads/main")).toBe(published);
  const command = /Git is set to push `topic` to `main`, which is protected.*Run `git (push -u origin \S+)`/u.exec(synced.text)?.[1];
  await git(cwd, "tag", "topic");
  await git(cwd, ...(command ?? "").split(" "));
  expect(await remote("refs/heads/topic")).toBe(await git(cwd, "rev-parse", "HEAD"));
  expect(await remote("refs/heads/main")).toBe(published);
}, timeLimit("derived65685ms"));

it("leaves the protected base alone when a tag shares its name, and recovers once the tag is renamed", async () => {
  const { cwd, published, remote } = await setup("full");
  await git(cwd, "commit", "--allow-empty", "-m", "add work"); await git(cwd, "tag", "main");

  const synced = await sync(cwd);

  expect(synced.exitCode, synced.text).toBe(0);
  expect(synced.text).toContain("A tag or another ref is also named `main`");
  expect(await remote("refs/heads/main")).toBe(published);

  await git(cwd, "tag", "-d", "main");
  expect((await sync(cwd)).text).toContain("did not push its 1 unpushed commit(s)");
  expect(await remote("refs/heads/main")).toBe(published);
}, timeLimit("derived65685ms"));
