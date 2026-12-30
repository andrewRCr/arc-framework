/** Real CLI warm-Errand base freshness, policy, and resume contracts. */

import { execFile } from "node:child_process";
import { readFile, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { promisify } from "node:util";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { SlugSchema } from "../../src/lib/kernel/index.js";
import { OwnerIdentitySchema, recordReferences } from "../../src/lib/store/identity.js";
import { readStoreRecord } from "../helpers/store/seed-store.js";
import { seedWorkUnit } from "../helpers/store/seed-work-unit.js";
import { timeLimit } from "../helpers/time-limit.js";
import { resolvedWorktreePaths } from "../helpers/resolved-worktree-paths.js";
import { removeGitBackedDirs } from "../helpers/temp-repo.js";
import { createTempRepo, git, runArc, runArcAnchoredSequence } from "./helpers.js";

const execFileAsync = promisify(execFile);

interface OpenResult {
  outcome: string;
  allocation?: { kind: string; checkoutPath: string };
  parentCheckoutPath?: string;
  error?: { message: string };
}

async function commitFixture(cwd: string, message: string): Promise<string> {
  await git(cwd, ["add", "-A"]);
  const tree = await git(cwd, ["write-tree"]);
  const parent = await git(cwd, ["rev-parse", "--verify", "HEAD"]).catch(() => null);
  const head = await git(cwd, ["commit-tree", tree, ...(parent === null ? [] : ["-p", parent]), "-m", message]);
  await git(cwd, ["update-ref", "HEAD", head, ...(parent === null ? [] : [parent])]);
  return head;
}

const IDENTITY = SlugSchema.parse("test-user");

/** Hold an Active work unit in the store on its branch, bound to the checkout that has it out. */
async function establishWorkUnit(cwd: string, name: string, owner: string): Promise<void> {
  const branch = `feat/${name}`;
  await seedWorkUnit(cwd, name, { identity: owner, branch, bind: cwd,
    meta: { state: "Active", owner, branch, workClass: "Light" } });
}

/** A work unit's meta as the store holds it, its version included, so an unchanged read shows no write reached it. */
async function readMeta(cwd: string, name: string): Promise<string> {
  const { content, version } = await readStoreRecord(cwd, IDENTITY,
    recordReferences["work-item/meta"](OwnerIdentitySchema.parse({ type: "work-item", name })));
  return `${version}\n${content}`;
}

/** The placement of the Errand generation the store holds under a slug, or null when it holds none. */
async function errandPlacement(cwd: string, slug: string): Promise<string | null> {
  return readStoreRecord(cwd, IDENTITY, recordReferences["work-item/record"](
    OwnerIdentitySchema.parse({ type: "work-item", name: slug }))).then((record) => record.placement?.kind ?? null, () => null);
}

async function setPolicy(cwd: string, policy: "always" | "prompt" | "disabled"): Promise<void> {
  const path = join(cwd, ".arc", "system", "arc-config.yml");
  let config = await readFile(path, "utf8");
  config = config.replace(/^branch.protection: .*$/m, "branch.protection: full")
    .replace(/^session.init_pull.base: .*$/m, `session.init_pull.base: ${policy === "prompt" ? "prompt" : "always"}`)
    .replace(/^session.remote_sync: .*$/m, `session.remote_sync: ${policy === "disabled" ? "disabled" : "enabled"}`);
  await writeFile(path, config);
}

describe("warm Errand base freshness", () => {
  interface Freshness {
    repository: string; parent: string; remote: string; base: string;
    parentHead: string; foreignHead: string; parentMeta: string; foreignMeta: string;
  }
  // each test takes the fixture its hook made as a variable of its own: a test cut at its time limit runs on beside the
  // next one, and the block's variable would by then name the next test's repositories
  let created: Freshness;
  const roots: string[] = [];

  beforeEach(async () => {
    const repository = await createTempRepo();
    roots.push(resolve(repository));
    const parent = `${repository}-parent`;
    const remote = `${repository}-remote.git`;
    const initialized = await runArc(["init", "--yes", "--name", "warm-freshness"], repository);
    expect(initialized.exitCode, initialized.stdout + initialized.stderr).toBe(0);
    await setPolicy(repository, "always");
    const base = await commitFixture(repository, "initialize fixture");
    // Git can leave a partial directory even when creation fails
    roots.push(resolve(remote));
    await execFileAsync("git", ["init", "--bare", "--initial-branch=main", remote]);
    await git(repository, ["remote", "add", "origin", remote]);
    await git(repository, ["push", "-u", "origin", "main"]);
    const designated = await runArc(["store", "remote", "origin", "push"], repository);
    expect(designated.exitCode, designated.stderr).toBe(0);
    roots.push(resolve(parent));
    await git(repository, ["worktree", "add", parent, "-b", "feat/parent", "main"]);
    await writeFile(join(parent, "parent.ts"), "export const parent = true;\n");
    const parentHead = await commitFixture(parent, "add parent work");
    await establishWorkUnit(parent, "parent", "test-user");
    await git(repository, ["switch", "-c", "feat/foreign"]);
    await writeFile(join(repository, "foreign.ts"), "export const foreign = true;\n");
    const foreignHead = await commitFixture(repository, "add foreign work");
    await establishWorkUnit(repository, "foreign", "test-user");
    const parentMeta = await readMeta(repository, "parent");
    const foreignMeta = await readMeta(repository, "foreign");
    await writeFile(join(parent, "unfinished.txt"), "parent work in progress\n");
    created = { repository, parent, remote, base, parentHead, foreignHead, parentMeta, foreignMeta };
  });

  afterEach(async () => {
    const paths = roots.splice(0);
    const [repository] = paths;
    try {
      if (repository !== undefined) {
        const roster = await git(repository, ["worktree", "list", "--porcelain", "-z"]);
        paths.push(...resolvedWorktreePaths(roster));
      }
    } finally {
      await removeGitBackedDirs([...new Set(paths)]);
    }
  });

  async function advanceRemote({ repository, base }: Freshness): Promise<string> {
    const head = await git(repository, ["commit-tree", "main^{tree}", "-p", base, "-m", "landed base change"]);
    await git(repository, ["push", "origin", `${head}:refs/heads/main`]);
    expect(await git(repository, ["rev-parse", "main"])).toBe(base);
    return head;
  }

  async function assertParentsPreserved(
    { parent, parentHead, repository, parentMeta, foreignHead, foreignMeta }: Freshness,
  ): Promise<void> {
    expect(await git(parent, ["rev-parse", "HEAD"])).toBe(parentHead);
    expect(await git(parent, ["branch", "--show-current"])).toBe("feat/parent");
    expect(await readMeta(repository, "parent")).toBe(parentMeta);
    expect(await readFile(join(parent, "unfinished.txt"), "utf8")).toBe("parent work in progress\n");
    expect(await git(repository, ["rev-parse", "HEAD"])).toBe(foreignHead);
    expect(await git(repository, ["branch", "--show-current"])).toBe("feat/foreign");
    expect(await readMeta(repository, "foreign")).toBe(foreignMeta);
  }

  async function open({ parent }: Freshness, slug: string): Promise<OpenResult> {
    const result = await runArcAnchoredSequence([["errand", "open", slug, "--json"]], parent);
    expect(result.results).toHaveLength(1);
    const opened = result.results[0] as OpenResult;
    return opened;
  }

  it("starts with distinct tips for the base and both work units", () => {
    const fixture = created;
    const { base, parentHead, foreignHead } = fixture;
    expect(new Set([base, parentHead, foreignHead]).size).toBe(3);
  });

  it.each(["stale", "current"] as const)("starts at the resolved %s base without changing other work units", async (state) => {
    const fixture = created;
    const { repository, parent, base } = fixture;
    const expected = state === "stale" ? await advanceRemote(fixture) : base;
    const opened = await open(fixture, "fresh-start");
    expect(opened).toMatchObject({ outcome: "applied", allocation: { kind: "spawned" }, parentCheckoutPath: parent });
    if (opened.allocation === undefined) throw new Error("No allocated checkout");
    expect(await git(opened.allocation.checkoutPath, ["rev-parse", "HEAD"])).toBe(expected);
    expect(await git(repository, ["rev-parse", "main"])).toBe(expected);
    await assertParentsPreserved(fixture);
  });

  it("refuses unavailable base evidence, rolls back its claim, and succeeds after repair", async () => {
    const fixture = created;
    const { repository, remote, base } = fixture;
    const expected = await advanceRemote(fixture);
    await git(remote, ["config", "uploadpack.hideRefs", "refs/heads/main"]);
    const refused = await open(fixture, "refresh-retry");
    expect(refused).toMatchObject({ outcome: "error", error: { message: expect.stringContaining("fetch-failed") } });
    expect(refused.allocation).toBeUndefined();
    expect(await git(repository, ["branch", "--list", "chore/refresh-retry-*"])).toBe("");
    // The store rolls back a fresh claim by retiring its generation, which it keeps at completed.
    expect(await errandPlacement(repository, "refresh-retry")).toBe("completed");
    expect(await git(repository, ["rev-parse", "main"])).toBe(base);
    await assertParentsPreserved(fixture);
    await git(remote, ["config", "--unset", "uploadpack.hideRefs"]);
    const retried = await open(fixture, "refresh-retry");
    expect(retried).toMatchObject({ outcome: "applied", allocation: { kind: "spawned" } });
    if (retried.allocation === undefined) throw new Error("No allocated checkout");
    expect(await git(retried.allocation.checkoutPath, ["rev-parse", "HEAD"])).toBe(expected);
    await assertParentsPreserved(fixture);
  }, timeLimit("derived65685ms"));

  it("refuses a dirty checked-out base and retries without touching either work unit", async () => {
    const fixture = created;
    const { repository } = fixture;
    const expected = await advanceRemote(fixture);
    const baseCheckout = `${repository}-base`;
    await git(repository, ["worktree", "add", baseCheckout, "main"]);
    const path = join(baseCheckout, ".gitignore");
    const original = await readFile(path, "utf8");
    await writeFile(path, original + "\nunfinished-base-edit\n");
    const refused = await open(fixture, "dirty-base-retry");
    expect(refused).toMatchObject({ outcome: "error", error: { message: expect.stringContaining("dirty-base-worktree") } });
    expect(refused.error?.message).toContain("retry Errand open");
    expect(await readFile(path, "utf8")).toBe(original + "\nunfinished-base-edit\n");
    expect(await git(repository, ["branch", "--list", "chore/dirty-base-retry-*"])).toBe("");
    await assertParentsPreserved(fixture);
    await writeFile(path, original);
    const retried = await open(fixture, "dirty-base-retry");
    expect(retried).toMatchObject({ outcome: "applied", allocation: { kind: "spawned" } });
    if (retried.allocation === undefined) throw new Error("No allocated checkout");
    expect(await git(retried.allocation.checkoutPath, ["rev-parse", "HEAD"])).toBe(expected);
    await assertParentsPreserved(fixture);
  }, timeLimit("derived65685ms"));

  it("keeps the existing local-ahead policy when there is nothing to pull", async () => {
    const fixture = created;
    const { repository, remote, base } = fixture;
    const local = await git(repository, ["commit-tree", "main^{tree}", "-p", base, "-m", "local base work"]);
    await git(repository, ["update-ref", "refs/heads/main", local, base]);
    const opened = await open(fixture, "local-ahead-start");
    expect(opened).toMatchObject({ outcome: "applied", allocation: { kind: "spawned" } });
    if (opened.allocation === undefined) throw new Error("No allocated checkout");
    expect(await git(opened.allocation.checkoutPath, ["rev-parse", "HEAD"])).toBe(local);
    expect(await git(remote, ["rev-parse", "main"])).toBe(base);
    await assertParentsPreserved(fixture);
  });

  it.each(["prompt", "disabled"] as const)("honors %s base-refresh policy", async (policy) => {
    const fixture = created;
    const { repository, parent, base } = fixture;
    await advanceRemote(fixture);
    await setPolicy(parent, policy);
    const opened = await open(fixture, "policy-start");
    expect(opened).toMatchObject({ outcome: "applied", allocation: { kind: "spawned" } });
    if (opened.allocation === undefined) throw new Error("No allocated checkout");
    expect(await git(opened.allocation.checkoutPath, ["rev-parse", "HEAD"])).toBe(base);
    expect(await git(repository, ["rev-parse", "main"])).toBe(base);
    await assertParentsPreserved(fixture);
  });

  it("resumes the preserved head without refreshing a newer unavailable base", async () => {
    const fixture = created;
    const { parent, remote, base } = fixture;
    const nextBase = await advanceRemote(fixture);
    await git(remote, ["config", "uploadpack.hideRefs", "refs/heads/main"]);
    // Refresh is disabled only for the first creation; re-entry uses the parent's always policy.
    await setPolicy(parent, "prompt");
    const sequence = await runArcAnchoredSequence([
      ["errand", "open", "retained-head", "--json"],
      { command: ["git", "push", "-u", "origin", "HEAD"], cwdFromPreviousJson: "allocation.checkoutPath" },
      { args: ["errand", "leave", "retained-head", "--state", "paused", "--json"], reuseResolvedCwd: true },
      { command: [process.execPath, "-e", "const fs=require('node:fs');const p=process.argv[1];fs.writeFileSync(p,fs.readFileSync(p,'utf8').replace('session.init_pull.base: prompt','session.init_pull.base: always'));", join(parent, ".arc", "system", "arc-config.yml")], cwd: parent },
      { args: ["errand", "open", "retained-head", "--json"], cwd: parent },
    ], parent, { timeout: timeLimit("derived65685ms") });
    expect(sequence.exitCode, sequence.stdout + sequence.stderr).toBe(0);
    const resumed = sequence.results.at(-1) as OpenResult;
    expect(resumed).toMatchObject({ outcome: "applied", allocation: { kind: "spawned" } });
    if (resumed.allocation === undefined) throw new Error("No allocated checkout");
    expect(await git(resumed.allocation.checkoutPath, ["rev-parse", "HEAD"])).toBe(base);
    expect(await git(remote, ["rev-parse", "main"])).toBe(nextBase);
    await assertParentsPreserved(fixture);
  }, timeLimit("derived65685ms"));
});
