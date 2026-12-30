/** release the exact source retained by the last proved ended execution */
import { lstat } from "node:fs/promises";
import { join } from "node:path";
import type { GitCommonStateSnapshotEntry } from "../../../lib/git-common-state.js";
import { localPathContains, localPathsEqual } from "../../../lib/local-path-identity.js";
import { LOCAL_REVIEW_ROOT_SEGMENTS } from "../../../lib/local-review-root.js";
import { sameOwner } from "../../../lib/store/identity.js";
import { createReviewOutcomePort } from "../../../lib/store/kinds/review/outcome/access.js";
import type { LocalReviewState } from "../core/operation-state-schema.js";
import type { LocalReviewSource } from "../core/local-review-source.js";
import { scanRegisteredWorktrees } from "../../../lib/git/worktree-roster.js";
import { nativeReviewInFlightOperationPart } from "../hosts/local/in-flight-state-store.js";
import { RepositoryLocalReviewSourceStore, sourceRecordName } from "../hosts/local/source-store.js";
import { RepositoryLocalReviewSourceSweepAdapter } from "../hosts/local/source-sweep.js";
import { createNativeLocalSourceSweepRecords } from "../hosts/local/source-sweep-records.js";
import { removeRetainedReview, terminalFlightLocation,
  type RetainedReview, type TerminalReviewContext } from "./terminal-review-records.js";

/** references and possible pin holders from the one in-flight snapshot */
export class TerminalSourceInventory {
  private readonly sources = new Map<string, string[]>();
  private readonly operations = new Map<string, GitCommonStateSnapshotEntry[]>();
  private readonly removed = new Set<string>();

  constructor(entries: readonly GitCommonStateSnapshotEntry[], records: readonly RetainedReview[]) {
    for (const entry of entries) addToGroup(this.operations, entry.name.slice(entry.name.lastIndexOf("-") + 1), entry);
    for (const record of records) {
      if (record.state.kind === "local-review") addToGroup(this.sources, record.state.sourceRef, record.name);
    }
  }

  /** release only when no remaining execution holds the descriptor or operation's pins */
  async remove(ctx: TerminalReviewContext, record: RetainedReview<LocalReviewState>): Promise<boolean> {
    if (await ctx.publisher.read(terminalFlightLocation, record.name) !== record.content) return false;
    if (!this.otherReference(record) && !await this.releaseLast(ctx, record)) return false;
    const removed = await removeRetainedReview(ctx, record);
    if (removed) this.removed.add(record.name);
    return removed;
  }

  private otherReference(record: RetainedReview<LocalReviewState>): boolean {
    return this.sources.get(record.state.sourceRef)?.some(name => name !== record.name && !this.removed.has(name)) === true;
  }

  private async releaseLast(ctx: TerminalReviewContext, record: RetainedReview<LocalReviewState>): Promise<boolean> {
    const { operationId } = record.state;
    const suffix = nativeReviewInFlightOperationPart(operationId);
    const related = this.operations.get(suffix)?.filter(entry => !this.removed.has(entry.name)) ?? [];
    const holders = await createNativeLocalSourceSweepRecords({ publisher: ctx.publisher, store: ctx.store,
      projectId: () => Promise.resolve(ctx.repositoryId), operationIds: [operationId], snapshot: related,
      isComplete: async state => {
        if (state.workItem === undefined) return false;
        if (sameOwner(state.workItem, record.owner)) return true;
        const outcome = await createReviewOutcomePort(ctx.store, state.workItem).read(state.operationId);
        return outcome?.value.target.targetId === state.targetId && outcome.value.local?.requestId === state.requestId;
      } });
    // the caller has already proved ending or non-admission for this exact owner
    return await holders.canRelease(operationId, record.owner) && await releaseSource(ctx, record.state);
  }
}

function addToGroup<T>(groups: Map<string, T[]>, key: string, value: T): void {
  const group = groups.get(key) ?? [];
  group.push(value);
  groups.set(key, group);
}

async function releaseSource(ctx: TerminalReviewContext, state: LocalReviewState): Promise<boolean> {
  const { operationId, sourceRef, sourceDigest } = state;
  const materials = join(ctx.commonDir, ...LOCAL_REVIEW_ROOT_SEGMENTS, operationId);
  const pin = `refs/arc/review/local/${operationId}`;
  const sources = new RepositoryLocalReviewSourceStore(ctx.publisher);
  const source = await sources.readSource(sourceRef);
  if (source === null) return sourceAlreadyReleased(ctx, materials, pin, operationId);
  if (sourceRecordName(source) !== sourceRef || source.repositoryId !== ctx.repositoryId || source.sourceDigest !== sourceDigest
    || source.reachabilityRef !== pin || !await localPathsEqual(source.materializationRef, materials)) return false;
  if (!await exactReviewMaterialization(ctx, materials, source) || !await sourcePinsMatch(ctx, source, operationId)) return false;
  await new RepositoryLocalReviewSourceSweepAdapter(ctx.exec, ctx.cwd).releaseWithinLock(operationId,
    { commonDir: ctx.commonDir, pruneMissing: false });
  await sources.deleteSource(sourceRef, source);
  return true;
}

async function exactReviewMaterialization(ctx: TerminalReviewContext, path: string, source: LocalReviewSource): Promise<boolean> {
  try {
    if (!(await lstat(path)).isDirectory() || !await localPathContains(ctx.commonDir, path)) return false;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return true;
    throw error;
  }
  const roster = await scanRegisteredWorktrees((command, args, options) => ctx.exec(command, args, { cwd: ctx.cwd, ...options }));
  if (!roster.ok) return false;
  for (const row of roster.worktrees) {
    if (!row.primary && row.detached && row.head === source.headSha && await localPathsEqual(row.path, path)) return true;
  }
  return false;
}

async function sourcePinsMatch(ctx: TerminalReviewContext, source: LocalReviewSource, operationId: string): Promise<boolean> {
  const expected = new Map([[source.reachabilityRef, source.headSha]]);
  if (source.correctionScope !== undefined && source.predecessorReachabilityRef !== undefined
    && source.basisReachabilityRef !== undefined) {
    expected.set(source.predecessorReachabilityRef, source.correctionScope.predecessorHeadSha);
    expected.set(source.basisReachabilityRef, source.correctionScope.basisHeadSha);
  }
  const { stdout } = await ctx.exec("git", ["for-each-ref", "--format=%(refname) %(objectname)", source.reachabilityRef,
    `refs/arc/review/local-scope/${operationId}/`], { cwd: ctx.cwd });
  return stdout.trim().split(/\r?\n/u).filter(Boolean).every(line => {
    const [reference, object] = line.split(" ");
    return reference !== undefined && object !== undefined && expected.get(reference) === object;
  });
}

async function sourceAlreadyReleased(ctx: TerminalReviewContext, materials: string, pin: string, operationId: string): Promise<boolean> {
  try { await lstat(materials); return false; }
  catch (error) { if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error; }
  const { stdout } = await ctx.exec("git", ["for-each-ref", "--count=1", pin, `refs/arc/review/local-scope/${operationId}/`], { cwd: ctx.cwd });
  return stdout.trim() === "";
}
