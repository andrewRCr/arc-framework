/** a real repository asked from an Errand's own checkout, with records and checkouts of other work in flight beside it */
import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { onTestFinished } from "vitest";
import { readInFlightOverlap, type InFlightOverlapOptions } from "../../src/lib/errand/store-overlap.js";
import type { GitExec } from "../../src/lib/git/exec.js";
import { ensureWorktreeMarkerIgnored, nodeWorktreeMarkerIgnoreFs, writeWorktreeMarker } from "../../src/lib/git/worktree-marker.js";
import { OwnerIdentitySchema, recordReferences } from "../../src/lib/store/identity.js";
import { cleanupTempDir, createTempRepo, makeGitExec } from "./integration.js";
import { createLifecycleHarness } from "./store/lifecycle-harness.js";

/** where an item's branch is held: nowhere but the repository, or in a checkout that its marker may or may not claim */
export type HeldIn = "no checkout" | "a checkout" | "an unclaimed checkout";

export type OverlapFixture = Awaited<ReturnType<typeof createOverlapFixture>>;

/** write a file below a folder, making the folders it needs */
export async function writeIn(folder: string, path: string, content: string): Promise<void> {
  await mkdir(dirname(join(folder, path)), { recursive: true });
  await writeFile(join(folder, path), content);
}

/** build the repository, with the asking Errand in flight and nothing else */
export async function createOverlapFixture() {
  const root = await createTempRepo("arc-in-flight-overlap-");
  onTestFinished(() => cleanupTempDir(root));
  const exec = makeGitExec(root), harness = createLifecycleHarness(), project: string = randomUUID();
  harness.store.environment.identity = "test-user";
  await writeIn(root, ".arc/system/arc-config.yml", "branch.base: main\nbranch.protection: full\nteam.mode: false\nsession.remote_sync: disabled\n");
  await writeIn(root, "src/shared.ts", "export const shared = 1;\n");
  await writeIn(root, "src/other.ts", "export const other = 1;\n");
  await exec("git", ["config", "arc.identity", "test-user"]);
  await exec("git", ["add", "."]);
  await exec("git", ["commit", "-qm", "base"]);
  await harness.seed(recordReferences["project-registry/identity"](OwnerIdentitySchema.parse({ type: "project", name: "overlap-project", uid: project })), "{}");

  const checkout = async (name: string, ...at: string[]): Promise<string> => {
    const path = join(root, ".arc-checkouts", name);
    await exec("git", ["worktree", "add", "-q", ...(at.length === 0 ? ["--detach", path, "main"] : [path, ...at])]);
    await ensureWorktreeMarkerIgnored(path, exec, nodeWorktreeMarkerIgnoreFs);
    return path;
  };
  const claim = (path: string, slug: string, claimId: string) => writeWorktreeMarker(path, { spawnedByArc: true,
    spawningIdentity: "test-user", createdAt: "2026-10-15T00:00:00Z", createdFor: { kind: "errand", slug, claimId }, provisioning: "ready" });

  /** put an Errand in flight on a branch of its own, committing the given files there */
  const errand = async (slug: string, options: { owner?: string; held?: HeldIn; files?: Record<string, string>; branch?: false } = {}) => {
    const { owner = "test-user", held = "no checkout", files = {} } = options, branch = `chore/${slug}`, claimId = randomUUID().replaceAll("-", "");
    await harness.seed(recordReferences["work-item/record"](OwnerIdentitySchema.parse({ type: "work-item", name: slug })), JSON.stringify({
      version: 3, slug, claimId, branch, createdAt: "2026-10-15T00:00:00Z", updatedAt: "2026-10-15T00:00:00Z", state: "open", changeRequest: null,
      kind: "errand", purpose: "errand", savedHead: null, owner, intent: "Change some files", origin: "description", originEntry: null,
    }), { kind: "active" }, { branches: [{ repository: project, ref: branch, linkedAs: "created", excluded: [] }] });
    if (options.branch !== false) {
      await exec("git", ["branch", branch, "main"]);
      if (Object.keys(files).length > 0) await commitTo(branch, files);
    }
    const path = held === "no checkout" ? "" : await checkout(slug, branch);
    if (held === "a checkout") await claim(path, slug, claimId);
    return { slug, branch, claimId, path };
  };
  /** commit files to a branch that no checkout holds, and return the commit */
  const commitTo = async (branch: string, files: Record<string, string>): Promise<string> => {
    const path = await checkout(`writer-${randomUUID()}`, branch);
    for (const [file, content] of Object.entries(files)) await writeIn(path, file, content);
    await exec("git", ["add", "-A"], { cwd: path });
    await exec("git", ["commit", "-qm", "change"], { cwd: path });
    await exec("git", ["worktree", "remove", "--force", path]);
    return (await exec("git", ["rev-parse", branch])).stdout.trim();
  };

  const asking = await errand("asking", { held: "a checkout" });
  const read = (targetPaths: readonly string[], options: Partial<InFlightOverlapOptions> = {}) => readInFlightOverlap({
    store: harness.store, exec, cwd: asking.path, identity: "test-user", baseBranch: "main", targetPaths, ...options });
  return { ...harness, root, exec, project, asking, checkout, claim, errand, commitTo, read };
}

/** run an action once, just before the first Git call that matches */
export function onceBefore(exec: GitExec, matches: (args: readonly string[], cwd: string | undefined) => boolean, action: () => Promise<unknown>): GitExec {
  let pending = true;
  return async (command, args, options) => {
    if (pending && matches(args, options?.cwd)) { pending = false; await action(); }
    return exec(command, args, options);
  };
}
