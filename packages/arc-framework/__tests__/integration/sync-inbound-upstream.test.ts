/**
 * `arc sync` on a branch whose upstream has another name, against real clones. the inbound fast-forward, and every line
 * naming the remote branch, must follow the configured upstream even when origin also holds a branch with the local
 * branch's name.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { createStoreCommandPorts } from "../../src/commands/store-ports.js";
import { runStorePersonal } from "../../src/lib/store/personal-command.js";
import { runInit } from "../../src/commands/init.js";
import { handleSync, type SyncOptions } from "../../src/handlers/sync.js";
import { createStore } from "../../src/lib/store/create.js";
import { createDefaultStorePorts } from "../../src/lib/store/default-store-ports.js";
import type { SyncOutput } from "../../src/lib/sync-output.js";
import { getArcTemplatePath, getInternalTemplatePath, loadRecipe } from "../helpers/init-temp-repo.js";
import { DEFAULT_PROMPTS, execFileAsync, makeIOContext } from "../helpers/integration.js";
import { makeInteractionContext } from "../helpers/interaction-context.js";
import { setupMultiClone, type MultiClone } from "../helpers/multi-clone.js";

const TERMINAL = {};
const UNATTENDED = { promptInputIsTTY: false, promptOutputIsTTY: false };
let harness: MultiClone | undefined;

afterEach(async () => { await harness?.cleanup(); harness = undefined; });

async function git(cwd: string, ...args: string[]): Promise<string> {
  const { stdout } = await execFileAsync("git", ["-c", "core.hooksPath=/dev/null", ...args], { cwd });
  return stdout.trim();
}

async function pushNewCommit(cwd: string, branch: string): Promise<string> {
  await git(cwd, "switch", "--detach", "origin/main");
  await git(cwd, "commit", "--allow-empty", "-m", `work on ${branch}`);
  await git(cwd, "push", "origin", `HEAD:refs/heads/${branch}`);
  return git(cwd, "rev-parse", "HEAD");
}

/** put clone A on `work` tracking `origin/shared`, then have clone B advance `shared` and any other named branch */
async function setupRenamedUpstream(...alsoPushed: string[]): Promise<{ cwd: string; before: string; sharedTip: string }> {
  harness = await setupMultiClone({ cloneA: { config: { "arc.identity": "test-user", "arc.pushInterlock": "on-sync" } } });
  const { cloneA: cwd, cloneB: other } = harness;
  await runInit({ cwd, io: makeIOContext(cwd), templateDir: getArcTemplatePath(), internalTemplateDir: getInternalTemplatePath(),
    recipe: await loadRecipe(), prompts: DEFAULT_PROMPTS, identityResult: "test-user" });
  await git(cwd, "add", ".");
  await git(cwd, "commit", "-m", "install arc");
  await git(cwd, "push", "origin", "main", "main:refs/heads/shared");
  expect(await runStorePersonal(createStoreCommandPorts(cwd), { choice: "publish", to: harness.origin })).toMatchObject({ status: "ok" });
  await git(cwd, "switch", "-c", "work", "--track", "origin/shared");
  const before = await git(cwd, "rev-parse", "HEAD");
  await git(other, "fetch", "origin");
  const sharedTip = await pushNewCommit(other, "shared");
  for (const branch of alsoPushed) await pushNewCommit(other, branch);
  return { cwd, before, sharedTip };
}

/** run sync in process from the clone, returning its exit code and everything it printed */
async function sync(cwd: string, signals: Parameters<typeof makeInteractionContext>[0], opts: SyncOptions = {}) {
  const lines: string[] = [];
  const keep = (line: string): void => { lines.push(line); };
  const output: SyncOutput = { jsonMode: opts.json === true, intro: keep, outro: keep, note: keep,
    log: { info: keep, warn: keep, error: keep }, spinner: () => ({ start: () => undefined, stop: () => undefined }) };
  const stdout = vi.spyOn(process.stdout, "write").mockImplementation(chunk => { keep(String(chunk)); return true; });
  const original = { cwd: process.cwd(), exitCode: process.exitCode };
  process.exitCode = undefined;
  process.chdir(cwd);
  try {
    await handleSync(opts, output, makeInteractionContext(signals), createStore(createDefaultStorePorts({ checkoutRoot: cwd })));
    return { exitCode: process.exitCode ?? 0, text: lines.join("\n") };
  } finally {
    process.chdir(original.cwd);
    process.exitCode = original.exitCode;
    stdout.mockRestore();
  }
}

describe("arc sync with a renamed upstream", () => {
  it("fast-forwards from the upstream, not from a same-named remote branch", async () => {
    const { cwd, sharedTip } = await setupRenamedUpstream("work");
    const synced = await sync(cwd, TERMINAL);
    expect(await git(cwd, "log", "-1", "--format=%s")).toBe("work on shared");
    expect(await git(cwd, "rev-parse", "HEAD")).toBe(sharedTip);
    expect(synced.exitCode, synced.text).toBe(0);
  });

  it("fast-forwards when origin has no branch with the local name", async () => {
    const { cwd, sharedTip } = await setupRenamedUpstream();
    const synced = await sync(cwd, TERMINAL);
    expect(synced.exitCode, synced.text).toBe(0);
    expect(await git(cwd, "rev-parse", "HEAD")).toBe(sharedTip);
  });

  it("names the upstream when it plans a fast-forward or leaves the branch where it is", async () => {
    const { cwd, before } = await setupRenamedUpstream("work");
    expect((await sync(cwd, TERMINAL, { dryRun: true })).text).toContain("inbound fast-forward origin/shared");

    const behind = await sync(cwd, UNATTENDED);
    expect(behind.exitCode).toBe(1);
    expect(behind.text).toContain("origin/shared is ahead");
    expect(await git(cwd, "rev-parse", "HEAD")).toBe(before);

    await git(cwd, "commit", "--allow-empty", "-m", "local work");
    const local = await git(cwd, "rev-parse", "HEAD");
    const diverged = await sync(cwd, TERMINAL, { json: true });
    expect(diverged.exitCode).toBe(1);
    expect(diverged.text).toContain("diverged from origin/shared");
    expect(diverged.text).toContain("diverged from `origin/shared`");
    expect(diverged.text).not.toContain("origin/work");
    expect(await git(cwd, "rev-parse", "HEAD")).toBe(local);
  });
});
