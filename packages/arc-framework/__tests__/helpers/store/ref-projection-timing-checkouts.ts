/** Linked worktrees and settled projections for the command timing repository. */
import { appendFile, mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { resolveGitCommonDir, type GitExec } from "../../../src/lib/git/exec.js";
import { createExecaGitExec } from "../../../src/lib/git/process-executor.js";
import { ensureWorktreeMarkerIgnored, nodeWorktreeMarkerIgnoreFs, writeWorktreeMarker } from "../../../src/lib/git/worktree-marker.js";
import { createDefaultRefStorePorts, createRefStore, type Store } from "../../../src/lib/store/index.js";
import { endProjection, startProjection } from "../../../src/lib/store/projection/engine.js";
import { projectionProcessState } from "../../../src/lib/store/projection/process-state.js";
import { makeGitExec } from "../integration.js";
import { PREPARED_REMOTE_PATH } from "../prepared-repository.js";
import { createTempRepoCore, removeGitBackedDir } from "../temp-repo.js";
import { boundWorkUnitSubject } from "./bound-checkout.js";
import type { ProjectionTimingOwner } from "./ref-projection-timing.js";
import { success } from "./suite-tools.js";

interface TimingCheckoutRepository {
  root: string;
  exec: GitExec;
  cleanup: () => Promise<void>;
}

/** Give both template sizes the same code history. */
export async function createTimingCheckoutRepository(): Promise<TimingCheckoutRepository> {
  const root = await createTempRepoCore({ prefix: "arc-timing-checkout-", refFormat: "files", objectFormat: "sha1" });
  const date = "2026-01-01T00:00:00Z";
  const exec = createExecaGitExec(undefined, { ...process.env, GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date });
  const anchored: GitExec = (command, args, options) => exec(command, args, { ...options, cwd: options?.cwd ?? root });
  return { root, exec: anchored, cleanup: () => removeGitBackedDir(root) };
}

/** Publish the template's imported state before a projection creates its local version token. */
async function publishTimingRemote({ root, exec }: TimingCheckoutRepository, branch: string): Promise<void> {
  const remote = join(root, PREPARED_REMOTE_PATH);
  await exec("git", ["init", "--bare", "--initial-branch=main", "--object-format=sha1", remote]);
  await exec("git", ["remote", "add", "origin", remote]);
  await exec("git", ["config", "remote.origin.arc-state", "push"]);
  await exec("git", ["push", "--set-upstream", "origin", "main", branch, "refs/arc/*:refs/arc/*"]);
}

async function settleProjection(checkout: string, store: Store): Promise<void> {
  const input = { checkout, store };
  const started = await startProjection(input);
  await endProjection(input);
  if (started.kind !== "ready") throw new Error(`Projection at ${checkout} did not start: ${JSON.stringify(started)}`);
  const { diagnostics } = projectionProcessState();
  if (diagnostics.length) throw new Error(`Projection at ${checkout} reported ${JSON.stringify(diagnostics)}`);
}

export async function prepareTimingCheckouts(repository: TimingCheckoutRepository, store: Store, owners: readonly ProjectionTimingOwner[],
  count: number): Promise<void> {
  const { root, exec } = repository;
  const active = owners.filter(owner => owner.role === "active").slice(0, count);
  const current = active[0];
  if (!current || active.length !== count) throw new Error("Each timing checkout needs an active unit to claim");
  const worktrees = join(root, ".arc-fixture", "worktrees");
  await mkdir(worktrees, { recursive: true });
  await appendFile(join(await resolveGitCommonDir(exec, root), "info", "exclude"), "/.arc-fixture/\n");
  await ensureWorktreeMarkerIgnored(root, exec, nodeWorktreeMarkerIgnoreFs);
  for (const { reference } of active) {
    const owner = success(await store.read({ reference }));
    const name = owner.reference.owner.name;
    const checkout = join(worktrees, name);
    await exec("git", ["worktree", "add", "-b", `feat/${name}`, checkout]);
    await writeWorktreeMarker(checkout, { spawnedByArc: true, spawningIdentity: "andrew", createdAt: new Date(0).toISOString(),
      createdFor: boundWorkUnitSubject(owner) });
  }
  const currentName = current.reference.owner.name;
  await advanceTimingBranches(exec, root, join(worktrees, currentName));
  await publishTimingRemote(repository, `feat/${currentName}`);
}

async function advanceTimingBranches(exec: GitExec, root: string, checkout: string): Promise<void> {
  await writeFile(join(checkout, "unit.txt"), "Unit implementation.\n");
  await exec("git", ["add", "unit.txt"], { cwd: checkout });
  await exec("git", ["commit", "-m", "Add unit implementation"], { cwd: checkout });
  await appendFile(join(checkout, "unit.txt"), "Unit refinement.\n");
  await exec("git", ["commit", "-am", "Refine unit implementation"], { cwd: checkout });

  await writeFile(join(root, "base.txt"), "Integration branch update.\n");
  await exec("git", ["add", "base.txt"]);
  await exec("git", ["commit", "-m", "Advance integration branch"]);
}

/** Materialize after relocation so projected holder paths are rendered for the copy. */
export async function settleTimingCheckouts(root: string): Promise<void> {
  const exec = makeGitExec(root);
  const { stdout } = await exec("git", ["worktree", "list", "--porcelain", "-z"]);
  const store = createRefStore(createDefaultRefStorePorts({ checkoutRoot: root, backingRepository: async () => null }));
  for (const field of stdout.split("\0")) {
    if (field.startsWith("worktree ")) await settleProjection(field.slice("worktree ".length), store);
  }
}
