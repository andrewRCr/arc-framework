/** Cursor-authorized reopening over record identity rather than checkout artifact paths. */
import { posix } from "node:path";
import type { StoreRecord } from "../../store/read.js";
import type { Store } from "../../store/contract.js";
import { canonicalize } from "../../kernel/index.js";
import { SingletonPublicationBoundarySchema } from "../../store/kinds/review/integration-boundary/singleton.js";
import { parseIntegrationBoundaryContent } from "../../store/kinds/review/integration-boundary/parser.js";
import { IntegrationBoundaryLocusV2Schema } from "../../../scripts/review-gate/policy/integration-boundary-locus-v2.js";
import { projectCandidateReviewBoundary } from "../../../scripts/review-gate/policy/integration-boundary-locus.js";
import type { StoreTransitionInputs } from "../store-transition-types.js";
import { recordReferences } from "../../store/identity.js";
import { listRecordConflicts } from "../../store/conflict-diagnostics.js";
import { checkAdvancingPause } from "../../store/lifecycle-pause.js";
import { readWorkUnitTaskList, readWorkUnit, readLifecycleMetaFields, workUnitMetaPath, recordPut } from "../../store/lifecycle-write.js";
import { lifecycleRecordPath } from "../../store/lifecycle-record-path.js";
import { resolveTaskListCursor } from "../../task-list/cursor.js";
import { executeTransition, type ExecuteTransitionContext } from "../lifecycle-executor.js";
import { finishStoreSideEffects } from "../lifecycle-store-executor.js";
import { readHistoricalMetaState } from "../../store/kinds/meta/history.js";
import type { StoreResult } from "../../store/refusal.js";
import type { ReopenParams, ReopenResult } from "./reopen.js";
/** reopen an Integrating design unit, or finish one whose records an earlier run saved, under the task cursor's authority */
export async function runStoreReopen(ctx: ExecuteTransitionContext & { store: Store }, params: ReopenParams): Promise<ReopenResult> {
  const read = params.reference === undefined ? await readWorkUnit(ctx.store, params.name)
    : await ctx.store.read({ reference: params.reference });
  if (read.status === "refused") return { status: "rejected", reason: read.refusal.condition, refusal: read.refusal };
  const primary = read.result, parsed = readLifecycleMetaFields(primary);
  if (parsed.status === "refused") return { status: "rejected", reason: parsed.refusal.condition, refusal: parsed.refusal, remedy: parsed.refusal.remedy };
  const meta = parsed.result;
  if (meta.state === "Active") return finishStoredReopen(ctx, params, primary, meta.taskList);
  if (meta.state !== "Integrating") return { status: "rejected", reason: `Cannot reopen ${params.name}: its State is ${meta.state}.` };
  return withdrawStoredPublication(ctx, params, primary, meta.taskList);
}

async function withdrawStoredPublication(ctx: ExecuteTransitionContext & { store: Store }, params: ReopenParams, primary: StoreRecord,
  binding: string | null): Promise<ReopenResult> {
  const pause = await checkAdvancingPause(ctx.store, params.name, primary);
  if (pause.status === "rejected") return pause;
  const task = await storedTaskAuthority(ctx.cwd, ctx.store, primary, binding, params.nextTask);
  if (task.status === "rejected") return task;
  const review = await storedReviewWithdrawal(ctx.store, primary);
  if (review.status === "rejected") return review;
  const requested = task.requested;
  const metaPath = await workUnitMetaPath(ctx.cwd, primary);
  // a singleton with no task resumes at the reads of the first workflow; a private plan keeps the table's preparation
  const workflow = requested !== undefined ? "process-task-loop" : review.singleton ? "verify-work-unit" : undefined;
  const outcome = await executeTransition(ctx, { verb: "reopen", slug: params.name, inputs: {
    storeTransition: { primary, preparedRecords: [task.record, ...review.records],
      additionalWrites: [recordPut(task.record), ...review.writes] },
    prMerged: params.prMerged, prWithdrawMode: params.withdrawMode ?? "close",
    ...(workflow === undefined ? {} : { currentWorkflowOverride: workflow }),
  } });
  return outcome.status === "ok" ? { status: "reopened", outcome, metaPath }
    : { status: "rejected", reason: outcome.message,
      ...(outcome.status === "rejected" && outcome.refusal !== undefined ? { refusal: outcome.refusal } : {}),
      ...(outcome.status === "rejected" && outcome.remedy !== undefined ? { remedy: outcome.remedy } : {}) };
}

/**
 * finish a reopen whose records an earlier run saved: its withdrawal runs again on the pull request it selects, which
 * the host skips where it already holds, and no record is written, so the publication is revoked once
 */
async function finishStoredReopen(ctx: ExecuteTransitionContext & { store: Store }, params: ReopenParams, primary: StoreRecord,
  binding: string | null): Promise<ReopenResult> {
  const reopened = await enteredActiveByReopen(ctx.store, primary);
  if (reopened.status === "refused") return { status: "rejected", reason: reopened.refusal.condition, refusal: reopened.refusal };
  if (!reopened.result) return { status: "rejected", reason: `Cannot reopen ${params.name}: its State is Active.` };
  const pause = await checkAdvancingPause(ctx.store, params.name, primary);
  if (pause.status === "rejected") return pause;
  const task = await storedTaskAuthority(ctx.cwd, ctx.store, primary, binding, params.nextTask);
  if (task.status === "rejected") return task;
  const mode = params.withdrawMode ?? "close";
  const remedy = { text: "Restore access to the pull request's host, then retry reopening.", argv: ["arc", "reopen", params.name,
    ...(mode === "draft" ? ["--keep-pr"] : []), ...(task.requested === undefined ? [] : ["--task", task.requested])] };
  if (params.prMerged === true) return { status: "rejected", remedy: { text: "Back the merged change out through a new design unit." },
    reason: `${params.name} is reopened, but its pull request has merged, so there is no request left to withdraw.` };
  if (params.prMerged !== false) return { status: "rejected", remedy,
    reason: `${params.name} is reopened, but its pull request's merge state can't be confirmed, so its withdrawal cannot finish.` };
  const outcome = await finishStoreSideEffects(ctx, { verb: "reopen", slug: params.name, primary,
    inputs: { prMerged: false, prWithdrawMode: mode } });
  if (outcome.status !== "ok") return { status: "rejected", remedy,
    reason: `${params.name} is reopened, but withdrawing its pull request did not finish: ${outcome.message}` };
  return { status: "reopened", metaPath: await workUnitMetaPath(ctx.cwd, primary), outcome: { ...outcome,
    advisories: [...outcome.advisories, "The reopen's records were already saved; this run finished withdrawing the pull request."] } };
}

/** whether the write that made the meta Active was a reopen: newest first, the last entry of the leading Active run */
async function enteredActiveByReopen(store: Store, primary: StoreRecord): Promise<StoreResult<boolean>> {
  const history = await store.history({ reference: primary.reference });
  if (history.status === "refused") return history;
  let entered: (typeof history.result)[number] | undefined;
  for (const entry of history.result) {
    if (readHistoricalMetaState(entry) !== "Active") break;
    entered = entry;
  }
  return { status: "ok", result: entered !== undefined && "verb" in entered.provenance && entered.provenance.verb === "reopen" };
}

async function storedReviewWithdrawal(store: Store, primary: StoreRecord): Promise<
  { status: "ready"; records: StoreRecord[]; writes: NonNullable<StoreTransitionInputs["additionalWrites"]>; singleton: boolean }
  | Extract<ReopenResult, { status: "rejected" }>> {
  const read = await store.read({ reference: recordReferences["review/integration-boundary"](primary.reference.owner) });
  if (read.status === "refused") return read.refusal.code === "not-found"
    ? { status: "ready", records: [], writes: [], singleton: false }
    : { status: "rejected", reason: read.refusal.condition, refusal: read.refusal, remedy: read.refusal.remedy };
  const saved = read.result;
  if (saved.conflicts.length > 0) return { status: "rejected",
    reason: `The integration boundary has unresolved conflicts. ${listRecordConflicts(saved.conflicts)}`,
    remedy: { text: "Resolve the named conflict records, then retry reopening the design unit." } };
  try {
    const boundary = parseIntegrationBoundaryContent(JSON.parse(saved.content));
    if (boundary.workUnit !== primary.reference.owner.name) throw new Error(
      "The integration boundary names another design unit.",
    );
    const withdrawn = boundary.schemaVersion === 3 ? withdrawSingletonPublication(boundary) : IntegrationBoundaryLocusV2Schema.parse({
      ...projectCandidateReviewBoundary({ workUnit: boundary.workUnit, candidateId: boundary.candidateId,
        candidateSubjectDigest: boundary.candidateSubjectDigest }, 2),
      ...(boundary.schemaVersion === 2 ? { terminus: boundary.terminus, deliveryReviewTermini: boundary.deliveryReviewTermini } : {}),
    });
    return { status: "ready", records: [saved], writes: [recordPut(saved, { content: canonicalize(withdrawn) })],
      singleton: boundary.schemaVersion === 3 };
  } catch (error) {
    return { status: "rejected", reason: `Repair the integration boundary before reopening, then retry: ${String(error)}`,
      remedy: { text: "Repair the integration boundary record, then retry reopening the design unit." } };
  }
}

function withdrawSingletonPublication(boundary: ReturnType<typeof SingletonPublicationBoundarySchema.parse>) {
  return SingletonPublicationBoundarySchema.parse({
    ...boundary, locus: "review-pending", readinessBinding: null, reservation: null,
    nextAction: { kind: "continue-review", command: `arc review pre-publication ${boundary.workUnit}`,
      interactionText: "Resolve review at the reopened design unit's head." },
  });
}

async function storedTaskAuthority(checkoutRoot: string, store: Store, primary: StoreRecord, binding: string | null, nextTask?: string): Promise<
  { status: "ready"; requested: string | undefined; record: StoreRecord } | Extract<ReopenResult, { status: "rejected" }>> {
  const task = await readWorkUnitTaskList(store, primary.reference.owner);
  if (task.status === "refused") return { status: "rejected", reason: task.refusal.condition, refusal: task.refusal };
  const path = await lifecycleRecordPath(checkoutRoot, primary, task.result);
  if (path === null || binding !== posix.basename(path)) return { status: "rejected", reason: "The canonical task-list binding is unavailable." };
  const cursor = resolveTaskListCursor(task.result.content);
  if (cursor.status === "malformed") return { status: "rejected", reason: `Malformed task cursor at line ${cursor.error.line}: ${cursor.error.message}` };
  const requested = nextTask?.trim();
  if (cursor.status === "found") {
    const expected = `Task ${cursor.cursor.leaf.id} — ${cursor.cursor.leaf.title}`;
    if (requested !== expected) return { status: "rejected", reason: `Reopen requires --task '${expected}' for the open executable task.` };
  } else if (requested !== undefined) return { status: "rejected", reason: "The canonical task list has no open task; omit --task." };
  return { status: "ready", requested, record: task.result };
}
