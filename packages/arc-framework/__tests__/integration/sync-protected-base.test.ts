/** `arc sync` on the base branch against a real remote: full protection keeps its commits local, and state still syncs */
import { afterEach, expect, it } from "vitest";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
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

it.each(["full", "partial"] as const)("handles a merged local commit on the base under %s protection", async (protection) => {
  harness = await setupMultiClone({ cloneA: { config: { "arc.identity": "test-user", "arc.pushInterlock": "on-sync" } } });
  const cwd = harness.cloneA;
  await runInit({ cwd, io: makeIOContext(cwd), templateDir: getArcTemplatePath(), internalTemplateDir: getInternalTemplatePath(),
    recipe: await loadRecipe(), prompts: DEFAULT_PROMPTS, identityResult: "test-user" });
  const config = join(cwd, ".arc", "system", "arc-config.yml"), text = await readFile(config, "utf8");
  await writeFile(config, text.replace(/^branch\.protection:.*$/mu, `branch.protection: ${protection}`));
  await git(cwd, "add", "."); await git(cwd, "commit", "-m", "install arc"); await git(cwd, "push", "origin", "main");
  const published = await git(cwd, "rev-parse", "HEAD");
  await git(cwd, "switch", "-c", "topic"); await git(cwd, "commit", "--allow-empty", "-m", "add work");
  await git(cwd, "switch", "main"); await git(cwd, "merge", "--ff-only", "topic");
  const store = createStore(createDefaultStorePorts({ checkoutRoot: cwd }));
  success(await store.write({ action: "put", reference: recordReferences["personal/document"]({ type: "person", name: "test-user" } as never, "scratch/plan.md"),
    expected: null, content: "saved\n", provenance: { verb: "user", lifecycleAction: "save" } }));
  const remote = async (ref: string): Promise<string> => (await git(cwd, "ls-remote", "origin", ref)).split("\t")[0] ?? "";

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
}, 60_000);
