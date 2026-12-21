/** remove proved ended review execution after a successful terminal act */
import { RepositoryGitCommonStatePublisher, type GitCommonStateSnapshotEntry } from "../../../lib/git-common-state.js";
import { createProjectIdentityReader } from "../../../lib/store/project-identity.js";
import type { TerminalReviewCleanup } from "../../../lib/store/terminal-review-cleanup.js";
import { recordReferences, sameOwner } from "../../../lib/store/identity.js";
import type { StoreRecord } from "../../../lib/store/read.js";
import type { StoreResult } from "../../../lib/store/refusal.js";
import { createReviewOutcomePort } from "../../../lib/store/kinds/review/outcome/access.js";
import type { LocalReviewState } from "../core/operation-state-schema.js";
import { withRepositoryLocalReviewLock } from "../hosts/local/git-common-state.js";
import { nativeReviewInFlightRecordPrefix } from "../hosts/local/in-flight-state-store.js";
import { HostedRequestOwnerIndex, type HostedRequestOwnerEntry } from "../hosts/local/hosted-request-owner-index.js";
import { reviewOutcomeKey } from "../../../lib/store/kinds/review/outcome/key.js";
import { laneContinuationOperationId } from "../lane-progress.js";
import { recordPendingReviewRetirement } from "./review-closure-pending.js";
import { attemptOutcomeId, exactOwner, hasKind, matchingLaneEnding, readRetainedReview, removeRetainedReview,
  readLineageReviewEndings, standaloneReviewEnded, terminalFlightLocation, withTerminalReviewLock, type OwnerRecords, type OwnerSweep, type RetainedLane,
  type OutcomeIndex, type RetainedReview, type TerminalReviewContext, type TerminalReviewOwner } from "./terminal-review-records.js";
import { TerminalSourceInventory } from "./terminal-review-sources.js";

import { clearEndedHostedEntry, retireOwnHostedReviews } from "./terminal-review-hosted.js";

/** sweep the clone without letting an unavailable review record alter the terminal result */
export async function cleanTerminalReview(input: Parameters<TerminalReviewCleanup>[0],
  publisher = new RepositoryGitCommonStatePublisher(input.exec, input.cwd)): Promise<string | undefined> {
  const owner = exactOwner(input.owner) ? input.owner : undefined;
  if (!input.store.capabilities.stateOffBranch) return;
  const remaining = new Set<string>();
  try {
    const commonDir = await publisher.resolveCommonDir();
    const repositoryId = await (input.projectId ?? createProjectIdentityReader(input.store))();
    const ctx = { ...input, publisher, commonDir, repositoryId };
    const index = new HostedRequestOwnerIndex(publisher);
    const hostedEntries = await index.listOwnedEntries(repositoryId).catch(() => []);
    for (const { record } of hostedEntries) {
      if (owner !== undefined && record.workItem !== undefined && sameOwner(owner, record.workItem)) remaining.add(record.fingerprint);
    }
    const underSourceLock = () => withRepositoryLocalReviewLock(ctx.exec, ctx.cwd,
      () => cleanupLocalRecords(ctx, owner, hostedEntries, remaining), commonDir);
    const eligible = owner === undefined ? await underSourceLock()
      : await withTerminalReviewLock(ctx, `review-admission/${owner.uid}`, underSourceLock);
    await cleanupRemaining(ctx, index, hostedEntries, eligible, remaining);
    if (owner !== undefined && remaining.size > 0) {
      return `Review cleanup left ${remaining.size} clone-local review record(s) for ${owner.name} (${owner.uid}). They block nothing and need no action.`;
    }
  } catch {
    if (owner !== undefined) return `Review cleanup could not finish for ${owner.name} (${owner.uid}). Its remaining clone-local review state was kept, blocks nothing and needs no action.`;
  }
}

async function cleanupLocalRecords(ctx: TerminalReviewContext, owner: TerminalReviewOwner | undefined,
  hostedEntries: readonly HostedRequestOwnerEntry[], remaining: Set<string>): Promise<OwnerSweep[]> {
  const entries = await ctx.publisher.snapshot(terminalFlightLocation);
  const decoded = entries.flatMap(entry => readRetainedReview(entry) ?? []);
  const inventory = readInventory(entries, decoded, ctx.repositoryId, hostedEntries);
  if (owner !== undefined) {
    const prefix = nativeReviewInFlightRecordPrefix(owner.uid);
    for (const entry of entries) if (entry.name.startsWith(prefix)) remaining.add(entry.name);
  }
  const eligible = await readEligibleOwners(ctx, inventory, owner);
  const sources = new TerminalSourceInventory(entries, decoded);
  for (const candidate of eligible) {
    if (candidate.exact) await retireLocalAttempts(candidate, ctx);
    for (const record of candidate.records) {
      if (hasKind(record, "local-review") && canRemoveLocalExecution(record.state, candidate, ctx)
        && await sources.remove(ctx, record).catch(() => false)) remaining.delete(record.name);
    }
  }
  return eligible;
}

function readInventory(entries: readonly GitCommonStateSnapshotEntry[], decoded: readonly RetainedReview[],
  repositoryId: string, hostedEntries: readonly HostedRequestOwnerEntry[]): OwnerRecords[] {
  const groups = new Map<string, OwnerRecords>();
  const valid = new Set<string>();
  for (const record of decoded) {
    if (record.state.repositoryId !== repositoryId) continue;
    valid.add(record.name);
    const prefix = nativeReviewInFlightRecordPrefix(record.owner.uid);
    const group = groups.get(prefix) ?? { owner: record.owner, records: [], malformed: false };
    group.records.push(record);
    groups.set(prefix, group);
  }
  for (const entry of entries) {
    if (valid.has(entry.name)) continue;
    const group = groups.get(entry.name.slice(0, entry.name.lastIndexOf("-") + 1));
    if (group !== undefined) group.malformed = true;
  }
  for (const { record: { workItem } } of hostedEntries) {
    if (!exactOwner(workItem)) continue;
    const prefix = nativeReviewInFlightRecordPrefix(workItem.uid);
    if (!groups.has(prefix)) groups.set(prefix, { owner: workItem, records: [], malformed: false });
  }
  return [...groups.values()];
}

async function readEligibleOwners(ctx: TerminalReviewContext, groups: readonly OwnerRecords[], owner: TerminalReviewOwner | undefined): Promise<OwnerSweep[]> {
  const references = groups.map(group => recordReferences["work-item/meta"](group.owner));
  const primaries = await ctx.store.readMany?.({ references }).catch(() => undefined);
  const eligible: OwnerSweep[] = [];
  for (const [index, group] of groups.entries()) {
    const exact = owner !== undefined && sameOwner(owner, group.owner);
    const reference = references[index];
    if (reference === undefined) continue;
    const read = exact ? undefined : primaries?.[index] ?? await ctx.store.read({ reference }).catch(() => undefined);
    if (!exact && !isArchivedOwner(read, group.owner)) continue;
    const candidate = await readOwnerOutcomes(ctx, group, exact ? owner : undefined);
    if (candidate !== undefined) eligible.push(candidate);
  }
  return eligible;
}

function isArchivedOwner(read: StoreResult<StoreRecord> | undefined, owner: TerminalReviewOwner): boolean {
  return read?.status === "ok" && read.result.placement?.kind === "completed" && read.result.conflicts.length === 0
    && sameOwner(read.result.reference.owner, owner);
}

async function readOwnerOutcomes(ctx: TerminalReviewContext, group: OwnerRecords, owner?: TerminalReviewOwner): Promise<OwnerSweep | undefined> {
  const port = createReviewOutcomePort(ctx.store, owner ?? group.owner);
  const listing = await port.list().catch(() => undefined);
  if (listing?.status !== "complete") return;
  const outcomes: OutcomeIndex = new Map();
  let malformed = group.malformed;
  for (const { value, reference } of listing.records) {
    if (sameOwner(group.owner, reference.owner) && value.target.repositoryId === ctx.repositoryId
      && reference.key === reviewOutcomeKey(value)) outcomes.set(attemptOutcomeId(value), value);
    else malformed = true;
  }
  const candidate: OwnerSweep = { ...group, exact: owner !== undefined, outcomes, malformed };
  if (candidate.exact && ctx.lineageEnded) candidate.absentHistory = await readLineageReviewEndings(ctx, candidate);
  return candidate;
}

function canRemoveLocalExecution(state: LocalReviewState, candidate: OwnerSweep, ctx: TerminalReviewContext): boolean {
  const { outcomes } = candidate;
  const saved = outcomes.get(state.operationId);
  if (saved?.local?.requestId === state.requestId && saved.local.operationId === state.operationId
    && saved.target.targetId === state.targetId) return true;
  // lineage retirement can hide past admissions from the current-state listing
  if (candidate.malformed || (candidate.exact && ctx.lineageEnded && !candidate.absentHistory?.has(state.operationId))) return false;
  if (saved !== undefined || [...outcomes.values()].some(outcome => outcome.local?.requestId === state.requestId)) return false;
  return !candidate.records.some(record => hasLocalAttempt(record, state));
}

function hasLocalAttempt(record: RetainedReview, state: LocalReviewState): boolean {
  if (hasKind(record, "review-suspension")) return record.state.requestId === state.requestId;
  return hasKind(record, "lane-progress") && record.state.attempts.some(attempt => attempt.attemptId === state.operationId
    || attempt.local?.operationId === state.operationId || attempt.local?.requestId === state.requestId);
}

async function retireLocalAttempts(candidate: OwnerSweep, ctx: TerminalReviewContext): Promise<void> {
  const { records, outcomes, owner } = candidate;
  const executions = records.filter(record => hasKind(record, "local-review"));
  const writer = createReviewOutcomePort(ctx.store, owner);
  for (const { state } of records.filter(record => hasKind(record, "lane-progress"))) {
    for (const attempt of state.attempts) {
      if (attempt.local === undefined || outcomes.has(attempt.attemptId)) continue;
      const local = executions.find(record => record.state.operationId === attempt.local?.operationId
        && record.state.requestId === attempt.local.requestId);
      if (local === undefined) continue;
      const saved = await recordPendingReviewRetirement(writer, { state, attempt }, local.state).catch(() => undefined);
      if (saved !== undefined) outcomes.set(attempt.attemptId, saved);
    }
  }
}

async function cleanupRemaining(ctx: TerminalReviewContext, index: HostedRequestOwnerIndex,
  hostedEntries: readonly HostedRequestOwnerEntry[], eligible: readonly OwnerSweep[], remaining: Set<string>): Promise<void> {
  for (const candidate of eligible) {
    await retireOwnHostedReviews(ctx, candidate, index);
    for (const entry of hostedEntries) {
      if (entry.record.workItem === undefined || !sameOwner(candidate.owner, entry.record.workItem)) continue;
      if (await clearEndedHostedEntry(ctx, index, entry, candidate).catch(() => false)) remaining.delete(entry.record.fingerprint);
    }
    await cleanupOtherRecords(ctx, candidate, remaining);
  }
}

async function cleanupOtherRecords(ctx: TerminalReviewContext, candidate: OwnerSweep, remaining: Set<string>): Promise<void> {
  for (const record of candidate.records) {
    if (await removeOtherRecord(ctx, record, candidate.outcomes).catch(() => false)) remaining.delete(record.name);
  }
}

async function removeOtherRecord(ctx: TerminalReviewContext, record: RetainedReview, outcomes: OutcomeIndex): Promise<boolean> {
  if (!hasKind(record, "lane-progress")) return standaloneReviewEnded(record.state, outcomes) && removeRetainedReview(ctx, record);
  if (!allAttemptsEnded(record, outcomes)) return false;
  const lock = laneContinuationOperationId({ ...record.state, headSha: "" });
  return withTerminalReviewLock(ctx, lock, () => removeRetainedReview(ctx, record));
}

function allAttemptsEnded(record: RetainedLane, outcomes: OutcomeIndex): boolean {
  return record.state.attempts.every(attempt => matchingLaneEnding(record.state, attempt, outcomes.get(attemptOutcomeId(attempt))));
}
