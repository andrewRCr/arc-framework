/**
 * Resume a parked work unit by re-attaching its preserved branch and removing
 * the tracked-branch pointer record.
 *
 * @module
 */

import { join } from "node:path";
import { parseMetaRecord } from "../../active/meta-reader.js";
import type { ParsedMetaRecord } from "../../active/meta-schema.js";
import { describeSpawnLock, lockSpawnedCheckout, type SpawnLock } from "../../git/worktree-removal.js";
import { isSlugSafe } from "../../kernel/schema/slug.js";
import { resolveArcPath } from "../../layout/index.js";
import type { ComposedLifecycleIndexResult } from "../composed-lifecycle-index.js";
import { executeTransition, type ExecuteTransitionContext, type TransitionInputs, type TransitionOutcome } from "../lifecycle-executor.js";
import { buildLifecycleIndex } from "../lifecycle-index.js";

/** Filesystem operations for removing the pointer record and pruning its empty directory. */
export interface ParkResumeFs {
  rm(path: string): Promise<void>;
  readdir(path: string): Promise<string[]>;
  rmdir(path: string): Promise<void>;
}

/** The transition and pointer-record removal boundaries used by resume. */
export interface ParkContext {
  executor: ExecuteTransitionContext;
  fs: ParkResumeFs;
  /** Remote-aware lifecycle truth; omitted only by tree-compatible library callers. */
  composed?: ComposedLifecycleIndexResult;
}

/** Spawn-path `resume` (the default) — re-attaches the preserved branch in a fresh worktree. */
export interface ResumeSpawnParams {
  /** Target WU name. */
  name: string;
  /** In-place opt-out off by default — this is the spawning path. */
  inPlace?: false;
  /** Resolved `worktree.location_template` — where the re-attached worktree lands. */
  locationTemplate: string;
  /** Main-worktree basename — the `{repo}` expansion. */
  repo: string;
  /** Identity re-attaching the WU — the worktree ownership marker. */
  spawningIdentity: string;
  /** Project-supplied post-create provisioning script, run inside the new worktree when configured. */
  postCreateScript?: string;
  /** Resolved primary checkout path; source for registered harness-dir copy. */
  primaryWorktreePath?: string;
  /** Comma-separated registered harness dirs to copy from the primary checkout. */
  registeredHarnessDirs?: string;
}

/**
 * In-place `resume` (`--here`) — re-attaches the preserved branch in the current
 * checkout (`git checkout <branch>`), no worktree spawned. The spawn-only config
 * (location template / repo / identity) does not apply.
 */
export interface ResumeInPlaceParams {
  /** Target WU name. */
  name: string;
  /** Re-attach in the current worktree — no spawn. */
  inPlace: true;
}

/** The operational inputs a `resume` supplies to re-attach the preserved branch. */
export type ResumeParams = ResumeSpawnParams | ResumeInPlaceParams;

/** The outcome of a `resume` attempt — a rejection, or the re-attached meta path. */
export type ResumeResult =
  | { status: "rejected"; reason: string; worktreePath?: string; spawnLock?: SpawnLock }
  | {
      status: "resumed";
      outcome: TransitionOutcome;
      metaPath: string;
      /** The re-attached branch. */
      branch: string;
      /**
       * In-place only: the physical checkout was deferred (the pointer-record removal is staged but
       * uncommitted). The caller must commit the removal, then `git checkout <branch>` to re-attach —
       * switching branches first would discard the staged removal, orphaning the pointer.
       */
      inPlaceCheckoutPending: boolean;
      /** The fresh worktree the branch re-attached in; absent in place. */
      worktreePath?: string;
      /** The lock that worktree carries once the resume has otherwise completed; absent in place. */
      spawnLock?: SpawnLock;
    };
/**
 * Run `resume`: re-attach the preserved branch and remove the tracked-branch
 * pointer-record (the authoritative artifacts ride the re-attached branch back —
 * no git-mv relocate). By default this spawns a fresh worktree on the existing
 * branch (≈ the Materialize mechanic), so cwd stays on the tracked branch and the
 * pointer removal commits there cleanly. The `--here` opt-out (`inPlace`) instead
 * re-attaches in the current checkout, but **defers** the physical checkout
 * (`deferCheckout`): switching off the tracked branch first would discard the
 * staged pointer removal (orphaning the pointer), so the verb removes the pointer
 * and returns `inPlaceCheckoutPending` + `branch` for the caller to commit, then
 * `git checkout <branch>`. The branch re-attach rides the `reconcile-work-unit-worktree`
 * spawn leg in `createBranch: false` mode (the branch already exists); the worktree
 * spawn routes through the executor (the pointer-record *is* in this base tree, so
 * the WU resolves `parked`), and the pointer removal + empty-dir prune are this
 * verb's responsibility.
 *
 * @param ctx - The executor seams plus the pointer-record fs seam.
 * @param params - The target WU and (spawn path only) the worktree-spawn config.
 * @returns A rejection (no parked WU, or executor failure) or the re-attached meta path.
 */
export async function runResume(ctx: ParkContext, params: ResumeParams): Promise<ResumeResult> {
  const { name } = params;

  // `name` is interpolated into the parked-dir and meta paths below; reject a
  // non-slug before it can escape the artifact root via separators or dot-segments.
  if (!isSlugSafe(name)) {
    return {
      status: "rejected",
      reason: "`resume` requires a slug-safe name (`[a-z0-9-]`, no path separators or dot segments).",
    };
  }

  const index = ctx.composed?.index
    ?? await buildLifecycleIndex({ cwd: ctx.executor.cwd, fs: ctx.executor.indexFs });
  const entry = index.get(name);
  if (entry === undefined || entry.location !== "planned") {
    return { status: "rejected", reason: `\`${name}\` is not a parked design unit — nothing to resume.` };
  }
  const sourceMetaPath = ctx.composed === undefined
    ? entry.path
    : ctx.composed.recordsBySlug.get(name)?.writablePath;
  if (sourceMetaPath === undefined) {
    return {
      status: "rejected",
      reason: `Cannot resume \`${name}\`: composed lifecycle truth does not grant current-checkout write authority.`,
    };
  }
  const parkedSubdir = sourceMetaPath.slice(0, sourceMetaPath.lastIndexOf("/"));
  let record: ParsedMetaRecord;
  try {
    record = parseMetaRecord(await ctx.executor.indexFs.readFile(join(ctx.executor.cwd, sourceMetaPath)));
  } catch {
    return { status: "rejected", reason: `\`${name}\` is not a parked design unit — nothing to resume.` };
  }

  // A parked record must carry the preserved branch to re-attach. A null / `[none]`
  // Branch yields an opaque `git worktree add <path> [none]` failure downstream, so
  // reject cleanly here.
  const branch = record.branch ?? "[none]";
  if (branch === "[none]") {
    return {
      status: "rejected",
      reason: `\`${name}\` has no preserved branch to re-attach — nothing to resume (parked record's Branch is \`[none]\`).`,
    };
  }

  const inputs: TransitionInputs = {
    worktreeOp: params.inPlace
      ? {
          mutation: "spawn",
          inPlace: true,
          branch,
          wuName: name,
          createBranch: false,
          deferCheckout: true,
        }
      : {
          mutation: "spawn",
          branch,
          // Re-attach the preserved branch: a bare `git worktree add <path> <branch>`, no `-b`.
          createBranch: false,
          // Ignored on re-attach (no `-b`); carried only to satisfy the spawn op.
          base: branch,
          locationTemplate: params.locationTemplate,
          repo: params.repo,
          wuName: name,
          spawningIdentity: params.spawningIdentity,
          postCreateScript: params.postCreateScript,
          primaryWorktreePath: params.primaryWorktreePath,
          registeredHarnessDirs: params.registeredHarnessDirs,
        },
  };

  const roadmapHandler = ctx.executor.sideEffects?.["reconcile-roadmap"];
  const { outcome, spawned, deferredRoadmap } = await runProtectedResumeTransition(ctx.executor, name, inputs);
  if (outcome.status !== "ok") return {
    status: "rejected",
    reason: spawned.worktreePath === undefined ? outcome.message
      : `resume partially applied at ${spawned.worktreePath}: ${outcome.message}`,
    ...spawned,
  };

  // Remove the tracked-branch pointer-record and prune the emptied parked dir.
  // Spawn re-attaches in a separate worktree (cwd stays on the tracked branch), so
  // the artifacts are already back; in place the checkout is deferred (below), so
  // the removal lands on the tracked branch for the caller to commit before
  // switching — a checkout first would discard it, orphaning the pointer.
  // The branch is already re-attached via the transition; a removal failure here
  // leaves a half-applied resume (a stale pointer-record), so report it as such.
  try {
    await ctx.fs.rm(join(ctx.executor.cwd, sourceMetaPath));
    await ctx.executor.stageMeta?.(sourceMetaPath);
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err);
    return {
      status: "rejected",
      reason: `resume partially applied: branch re-attached, but the pointer-record removal failed — ${detail}`,
      ...spawned,
    };
  }
  const parkedAbs = join(ctx.executor.cwd, parkedSubdir);
  try {
    if ((await ctx.fs.readdir(parkedAbs)).length === 0) await ctx.fs.rmdir(parkedAbs);
  } catch {
    // Best-effort prune — a non-empty or already-gone dir is left as-is.
  }

  const advisories = [...outcome.advisories];
  for (const effectCtx of deferredRoadmap) {
    try {
      const advisory = await roadmapHandler?.(effectCtx);
      if (typeof advisory === "string" && advisory !== "") advisories.push(advisory);
    } catch (error) {
      advisories.push(
        `Resume completed, but ROADMAP reconciliation failed: ${error instanceof Error ? error.message : String(error)}.`,
      );
    }
  }
  const completedOutcome = advisories.length === outcome.advisories.length
    ? outcome
    : { ...outcome, advisories };

  return resumeCompletion({
    status: "resumed",
    outcome: completedOutcome,
    ...spawned,
    metaPath: resolveArcPath({
      kind: "work-unit-artifact",
      placement: { kind: "active", scope: { kind: "project" } },
      slug: name,
      artifact: "meta",
    }),
    branch,
    inPlaceCheckoutPending: params.inPlace === true,
  });
}

function resumeCompletion(result: Extract<ResumeResult, { status: "resumed" }>): ResumeResult {
  if (result.worktreePath !== undefined && result.spawnLock?.kind === "failed") return {
    status: "rejected", worktreePath: result.worktreePath, spawnLock: result.spawnLock,
    reason: `checkout retained: ${describeSpawnLock(result.worktreePath, result.spawnLock) ?? result.spawnLock.detail}`
      + " After locking it, continue work in the retained checkout; the placement has already applied.",
  };
  return result;
}

type RoadmapEffect = Parameters<NonNullable<NonNullable<ExecuteTransitionContext["sideEffects"]>["reconcile-roadmap"]>>[0];

interface ProtectedResumeTransition {
  outcome: Extract<TransitionOutcome, { status: "ok" }> | { status: "failed"; message: string };
  spawned: { worktreePath?: string; spawnLock?: SpawnLock };
  deferredRoadmap: RoadmapEffect[];
}

/** Protect a successful placement after both returned finalization failures and thrown post-spawn effects. */
async function runProtectedResumeTransition(
  executor: ExecuteTransitionContext, slug: string, inputs: TransitionInputs,
): Promise<ProtectedResumeTransition> {
  const transition = resumeTransitionExecutor(executor);
  let outcome: ProtectedResumeTransition["outcome"];
  try {
    const result = await executeTransition(transition.executor, { verb: "resume", slug, inputs });
    outcome = result.status === "ok" ? result : { status: "failed", message: result.message };
  } catch (error) {
    if (transition.spawnedPath() === undefined) throw error;
    outcome = { status: "failed", message: error instanceof Error ? error.message : String(error) };
  }
  const worktreePath = transition.spawnedPath();
  const spawnLock = worktreePath === undefined ? undefined : executor.exec === undefined
    ? { kind: "failed" as const, detail: "resume ran without a Git executor" }
    : await lockSpawnedCheckout(executor.exec, worktreePath);
  return {
    outcome, deferredRoadmap: transition.deferredRoadmap,
    spawned: {
      ...(worktreePath === undefined ? {} : { worktreePath }),
      ...(spawnLock === undefined ? {} : { spawnLock }),
    },
  };
}

/**
 * The executor a resume's transition runs through: ROADMAP reconciliation waits until the pointer-record is gone, and
 * a fresh worktree's path is kept so the resume can lock it once nothing can roll the spawn back.
 */
function resumeTransitionExecutor(executor: ExecuteTransitionContext): {
  executor: ExecuteTransitionContext; deferredRoadmap: RoadmapEffect[]; spawnedPath: () => string | undefined;
} {
  const deferredRoadmap: RoadmapEffect[] = [];
  let spawnedPath: string | undefined;
  const reconcile = executor.reconcileWorkUnitWorktree;
  return {
    deferredRoadmap,
    spawnedPath: () => spawnedPath,
    executor: {
      ...executor,
      reconcileWorkUnitWorktree: async (op) => {
        const placed = await reconcile(op);
        if (op.mutation === "spawn" && op.inPlace !== true && placed.mutation === "spawn") spawnedPath = placed.worktreePath;
        return placed;
      },
      ...(executor.sideEffects?.["reconcile-roadmap"] === undefined ? {} : {
        sideEffects: {
          ...executor.sideEffects,
          "reconcile-roadmap": (effectCtx: RoadmapEffect) => {
            deferredRoadmap.push(effectCtx);
            return Promise.resolve(undefined);
          },
        },
      }),
    },
  };
}
