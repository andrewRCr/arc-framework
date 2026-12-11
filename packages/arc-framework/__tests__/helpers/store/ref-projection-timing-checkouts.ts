/** Linked worktrees and settled projections for the command timing repository. */
import { appendFile, mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { ParsedMetaRecordSchema } from "../../../src/lib/active/meta-schema.js";
import { resolveGitCommonDir, type GitExec } from "../../../src/lib/git/exec.js";
import { createExecaGitExec } from "../../../src/lib/git/process-executor.js";
import { updateRefTransaction } from "../../../src/lib/git/ref-transaction.js";
import { ensureWorktreeMarkerIgnored, nodeWorktreeMarkerIgnoreFs, writeWorktreeMarker } from "../../../src/lib/git/worktree-marker.js";
import { SlugSchema } from "../../../src/lib/kernel/index.js";
import { createDefaultRefStorePorts, createRefStore, type RefStorePorts, type StateVersion, type Store } from "../../../src/lib/store/index.js";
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

export const TIMING_STATE_REMOTE = "origin";
export const TIMING_CURRENT_UNIT = "timing-active-0000";

export function timingLinkedUnits(owners: readonly ProjectionTimingOwner[], count: number): ProjectionTimingOwner[] {
  return owners.filter(owner => owner.role === "active").slice(0, count);
}

/** Give both template sizes the same code history. */
export async function createTimingCheckoutRepository(): Promise<TimingCheckoutRepository> {
  const root = await createTempRepoCore({ prefix: "arc-timing-checkout-", refFormat: "files", objectFormat: "sha1" });
  const date = "2026-01-01T00:00:00Z";
  const exec = createExecaGitExec(undefined, { ...process.env, GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date });
  const anchored: GitExec = (command, args, options) => exec(command, args, { ...options, cwd: options?.cwd ?? root });
  return { root, exec: anchored, cleanup: () => removeGitBackedDir(root) };
}

/** Publish the template's state while keeping local version tokens out of the remote. */
async function publishTimingRemote({ root, exec }: TimingCheckoutRepository, branch: string): Promise<void> {
  const remote = join(root, PREPARED_REMOTE_PATH);
  await exec("git", ["init", "--bare", "--initial-branch=main", "--object-format=sha1", remote]);
  await exec("git", ["remote", "add", TIMING_STATE_REMOTE, remote]);
  await exec("git", ["config", `remote.${TIMING_STATE_REMOTE}.arc-state`, "push"]);
  await exec("git", ["push", "--set-upstream", TIMING_STATE_REMOTE, "main", branch, "refs/arc/*:refs/arc/*", "^refs/arc/tmp/*"]);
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
  count: number, atHandoff?: (checkout: string) => Promise<void>): Promise<void> {
  const { root, exec } = repository;
  const active = timingLinkedUnits(owners, count);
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
  await advanceTimingBranches(exec, root, join(worktrees, currentName), atHandoff);
  await publishTimingRemote(repository, `feat/${currentName}`);
}

async function advanceTimingBranches(exec: GitExec, root: string, checkout: string,
  atHandoff?: (checkout: string) => Promise<void>): Promise<void> {
  await writeFile(join(checkout, "unit.txt"), "Unit implementation.\n");
  await exec("git", ["add", "unit.txt"], { cwd: checkout });
  await exec("git", ["commit", "-m", "Add unit implementation"], { cwd: checkout });
  await atHandoff?.(checkout);
  await appendFile(join(checkout, "unit.txt"), "Unit refinement.\n");
  await exec("git", ["commit", "-am", "Refine unit implementation"], { cwd: checkout });

  await writeFile(join(root, "base.txt"), "Integration branch update.\n");
  await exec("git", ["add", "base.txt"]);
  await exec("git", ["commit", "-m", "Advance integration branch"]);
}

/** Materialize after relocation so projected holder paths are rendered for the copy. */
export async function settleTimingCheckouts(root: string, longIdle = false): Promise<void> {
  const exec = makeGitExec(root);
  const { stdout } = await exec("git", ["worktree", "list", "--porcelain", "-z"]);
  const worktrees = stdout.split("\0\0").filter(record => record.startsWith("worktree ")).map(record => record.split("\0"));
  const ports = createDefaultRefStorePorts({ checkoutRoot: root, backingRepository: async () => null });
  const store = createRefStore(ports);
  const idle = longIdle ? worktrees.find(fields => fields.includes(`branch refs/heads/feat/${TIMING_CURRENT_UNIT}`)) : undefined;
  if (longIdle) {
    const path = idle?.[0]?.slice("worktree ".length);
    if (!path) throw new Error("A long-idle copy needs the current unit's linked checkout");
    const unit = success(await store.lookup({ kind: "slug", slug: SlugSchema.parse(TIMING_CURRENT_UNIT) }));
    const meta = success(await store.read({ reference: unit.reference }));
    const { stateAtHandoff } = ParsedMetaRecordSchema.parse(meta.fields);
    if (!stateAtHandoff) throw new Error("A long-idle copy needs a saved handoff state");
    await settleAtEarlierState(ports, store, path, stateAtHandoff);
  }
  for (const fields of worktrees) {
    const path = fields[0]?.slice("worktree ".length);
    if (path && fields !== idle) await settleProjection(path, store);
  }
}

async function manifestTips({ exec, checkoutRoot }: RefStorePorts, version: StateVersion): Promise<Map<string, string>> {
  const { stdout } = await exec("git", ["ls-tree", "-r", "--format=%(path) %(objectname)", version], { cwd: checkoutRoot });
  return new Map(stdout.trim().split("\n").map(line => {
    const [path, oid] = line.split(" ");
    if (!path || !oid) throw new Error("Invalid timing manifest entry");
    return [`refs/arc/${path}`, oid];
  }));
}

/** Let the engine write old files and their matching index while the independent copy holds the earlier tips. */
async function settleAtEarlierState(ports: RefStorePorts, store: Store, checkout: string, from: StateVersion): Promise<void> {
  const to = success(await store.version());
  const older = await manifestTips(ports, from);
  const latest = await manifestTips(ports, to);
  if (older.size !== latest.size) throw new Error("The timing window must keep the same state refs");
  const rewinds = [...older].flatMap(([ref, next]) => {
    const expected = latest.get(ref);
    if (!expected) throw new Error(`The timing window removed ${ref}`);
    return next === expected ? [] : [{ ref, next, expected }];
  });
  if (!rewinds.length) throw new Error("The timing window has no state changes");
  const options = { cwd: ports.checkoutRoot };
  const moved = await updateRefTransaction(ports, rewinds, options);
  if (moved.status !== "committed") throw new Error("The long-idle copy's state changed during setup");
  await settleProjection(checkout, store);
  const restored = await updateRefTransaction(ports, rewinds.map(({ ref, next, expected }) =>
    ({ ref, next: expected, expected: next })), options);
  if (restored.status !== "committed") throw new Error("The long-idle copy's state could not be restored");
}
