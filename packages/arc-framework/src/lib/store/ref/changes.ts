/** Landed record mutations between exact saved manifests, grouped across physical refs. */
import { StoreCreationReceiptReader } from "../commit-creation-receipt.js";
import type { ChangesInput, HistoryEntry } from "../contract.js";
import { malformedChangesLimit } from "../malformed-input.js";
import { restartOnVanishedStore } from "./repository.js";
import type { StoreRefusal, StoreResult } from "../refusal.js";
import { isCompletedGitFailure, isGitProcessError } from "../../git/process-error.js";
import { readRefManifest } from "./manifest-read.js";
import type { RefBackendContext } from "./context.js";
import { isLifecycleRef } from "./changes-ends.js";
import { lifecycleChangeWindows } from "./changes-lifecycle.js";
import { isArchiveRef } from "./archive-read.js";
import { createChangeWindowReader, rolledBackWindow, type RefChangeWindow } from "./changes-graph.js";
import { changeWindowReferences, changeWindowEvents, groupChangeBatches, type RefChangeEvent } from "./changes-records.js";
import { isUnavailableGraphFailure } from "./history-graph.js";
import { HistoricalReadMemo } from "./history-snapshots.js";
import type { OwnerIdentity } from "../identity.js";
import { checkRefKey, refKeyHome } from "./path-admission.js";
import { resolveChangeRestrictions, needsLifecycleWindows, matchesChangeRestriction, restrictedChangeWindow } from "./changes-scope.js";
import { projectIdentityQueries, projectOwnerFromObjects } from "./project-identity.js";
import { readBatchObjects, readRefTips } from "./batch-read.js";
import type { ChangeWindowReader } from "./changes-graph.js";

/** Compare immutable commit windows and retain each record's post-batch state once. */
export async function changesRefRecords(context: RefBackendContext, input: ChangesInput): Promise<StoreResult<HistoryEntry[]>> {
  const malformed = malformedChangesLimit(input.limit);
  if (malformed) return { status: "refused", refusal: malformed };
  for (const reference of input.references ?? []) {
    const invalid = checkRefKey(reference, context.registry, false);
    if (invalid) return { status: "refused", refusal: invalid };
  }
  const identity = await context.identity();
  const personal = input.references?.find(({ owner }) => owner.type === "person");
  if (identity === null && personal) return { status: "refused", refusal: { code: "not-found", class: "recoverable", reference: personal,
    condition: "No arc.identity is configured for identity history.", remedy: { text: "Configure arc.identity, then retry the comparison." } } };
  return restartOnVanishedStore(context, (bound) => compareBoundWindows(bound, input, identity));
}

/** Compare an admitted interval's windows in the repository its operation bound. */
async function compareBoundWindows(context: RefBackendContext, input: ChangesInput, identity: string | null): Promise<StoreResult<HistoryEntry[]>> {
  const [before, after] = await Promise.all([readRefManifest(context, input.from), readRefManifest(context, input.to)]);
  if (!before || !after) return { status: "refused", refusal: { code: "state-unresolvable", class: "recoverable",
    stateVersion: !before ? input.from : input.to, historyRefs: [], condition: "A compared manifest is not available in this clone.",
    remedy: { text: "Rebuild the saved comparison from current state, then retry with available state versions." } } };
  if (input.references?.length === 0) return { status: "ok", result: [] };
  const interval = { input, before, after };
  const restrictions = await admittedRestrictions(context, interval, identity);
  if (restrictions.status === "refused") return restrictions;
  input = { ...input, references: restrictions.result };
  const windows: RefChangeWindow[] = [...after].filter(([ref, upper]) => !isArchiveRef(ref) && !isLifecycleRef(ref) && before.get(ref) !== upper
    && (identity !== null || !ref.startsWith("refs/arc/user/"))).map(([ref, upper]) => ({ ref, upper, lower: before.get(ref), version: input.to }));
  const tooLong = input.limit === undefined ? null
    : await windowsOverLimit(context, await countedWindows(context, before, after, identity), input.limit);
  if (tooLong !== null) return { status: "refused", refusal: tooLong };
  const evidence = new StoreCreationReceiptReader();
  const replay: RefBackendContext = { ...context, replayObjects: true };
  const readWindow = createChangeWindowReader(replay, evidence);
  if (needsLifecycleWindows(context, input.references)) {
    const lifecycle = await lifecycleChangeWindows(context, { ...interval, input }, readWindow, evidence);
    if (lifecycle.status === "refused") return lifecycle;
    windows.push(...lifecycle.result);
  }
  windows.sort((left, right) => left.ref < right.ref ? -1 : left.ref > right.ref ? 1 : 0);
  const selected: RefChangeWindow[] = [];
  for (const window of windows) {
    const own = await restrictedChangeWindow(replay, window, input.references);
    if (own) selected.push(own);
  }
  const project = selected.some(({ ref }) => ref.startsWith("refs/arc/project/"))
    ? projectOwnerFromObjects(after, await readBatchObjects(context, projectIdentityQueries(after)), true) : { status: "ok" as const, result: null };
  if (project.status === "refused") return project;
  return collectChangeEvents(replay, input, selected, readWindow, project.result ?? undefined);
}

/**
 * Resolve the compared records, and refuse when the later state lacks a permanent one the earlier held. ARC never removes
 * one, so it went outside ARC, and no window can say so without a later commit. Ended items and archive quarters are
 * compared their own way. A person's records count for the configured identity alone, and not once the later state brings
 * in someone the earlier lacked, which is a change of identity.
 */
async function admittedRestrictions(context: RefBackendContext, interval: Parameters<typeof resolveChangeRestrictions>[1],
  identity: string | null): ReturnType<typeof resolveChangeRestrictions> {
  const resolved = await resolveChangeRestrictions(context, interval);
  if (resolved.status === "refused") return resolved;
  const compared = resolved.result?.map((reference) => refKeyHome(reference, context.registry).ref);
  const people = new Set([...interval.before.keys()].map(refPerson));
  const own = [...interval.after.keys()].every((ref) => people.has(refPerson(ref)) || refPerson(ref) === undefined) ? identity : null;
  const vanished = [...interval.before.keys()].filter((ref) => !interval.after.has(ref) && !isLifecycleRef(ref) && !isArchiveRef(ref)
    && (refPerson(ref) ?? own) === own && (compared === undefined || compared.includes(ref)));
  return vanished.length === 0 ? resolved
    : { status: "refused", refusal: rolledBackWindow(vanished, `The compared state no longer holds ${vanished.join(", ")}.`) };
}

/** The person a ref's records belong to, if they are one person's. */
function refPerson(ref: string): string | undefined { return /^refs\/arc\/user\/([^/]+)\//u.exec(ref)?.[1]; }

/**
 * The commit ranges that estimate how many commits the interval holds: each live ref it moved, archive quarter refs left
 * out, and each work item or cohort that ended inside it, from its old live tip to its retained history.
 *
 * The estimate is low for an item created and ended inside the interval, or edited after it ended, since neither manifest
 * holds a live ref for it. It is high for a reopened item, whose earlier history all counts because the reopen removed the
 * history ref that would bound it. Retained history is read as it stands now, so an item that ends or reopens after the
 * interval shifts the estimate too. A low estimate answers a longer interval than the limit asks for, and a high one
 * refuses a shorter one. Exact bounds need the end-window scan, which this check runs ahead of.
 */
async function countedWindows(context: RefBackendContext, before: ReadonlyMap<string, string>, after: ReadonlyMap<string, string>,
  identity: string | null): Promise<{ upper: string; lower: string | undefined }[]> {
  const counted = (ref: string): boolean => !isArchiveRef(ref) && (identity !== null || !ref.startsWith("refs/arc/user/"));
  const moved = [...after].filter(([ref, upper]) => counted(ref) && before.get(ref) !== upper);
  const ended = [...before].filter(([ref]) => isLifecycleRef(ref) && !after.has(ref));
  const lifecycle = ended.length > 0 || moved.some(([ref]) => isLifecycleRef(ref) && !before.has(ref));
  const tips = lifecycle ? await readRefTips(context, { includeHistory: true }) : new Map<string, string>();
  const retained = (ref: string): string | undefined => isLifecycleRef(ref) ? tips.get(ref.replace("refs/arc/", "refs/arc/history/")) : undefined;
  return [...moved.map(([ref, upper]) => ({ upper, lower: before.get(ref) ?? retained(ref) })),
    ...ended.flatMap(([ref, lower]) => { const upper = retained(ref); return upper === undefined || upper === lower ? [] : [{ upper, lower }]; })];
}

/**
 * Count the ranges' commits, each once, before any window, end or lifecycle read, and refuse past the caller's limit. A
 * commit confirmed missing, or a range end that cannot be read, leaves the decision to the window reads, which refuse by
 * name; any other failure is thrown, since going on could start the long replay the limit exists to avoid.
 */
async function windowsOverLimit(context: RefBackendContext, windows: readonly { upper: string; lower: string | undefined }[],
  limit: number): Promise<StoreRefusal | null> {
  if (windows.length === 0) return null;
  const revisions = windows.flatMap(({ upper, lower }) => [upper, ...lower === undefined ? [] : [`^${lower}`]]);
  let stdout: string;
  try {
    stdout = await context.execInput(["rev-list", "--count", "--stdin"], `${revisions.join("\n")}\n`,
      { cwd: context.checkoutRoot, objectAccess: "local-only", diagnosticLocale: "stable" });
  } catch (error) {
    if (await isUnavailableGraphFailure(context, error) || await failedOnUnreadableEnd(context, error, windows)) return null;
    throw error;
  }
  const commits = Number.parseInt(stdout.trim(), 10);
  if (!Number.isSafeInteger(commits) || commits <= limit) return null;
  return { code: "window-too-long", class: "recoverable", commits, limit,
    condition: `The compared state is about ${String(commits)} commits behind, more than the requested limit of ${String(limit)}.`,
    remedy: { text: "Lay current state instead of replaying the changes, or compare a nearer state." } };
}

/** Whether a completed count failed with a range end missing or damaged, however Git words the damage. */
async function failedOnUnreadableEnd(context: RefBackendContext, error: unknown,
  windows: readonly { upper: string; lower: string | undefined }[]): Promise<boolean> {
  if (!isGitProcessError(error) || !isCompletedGitFailure(error)) return false;
  const ends = new Set(windows.flatMap(({ upper, lower }) => lower === undefined ? [upper] : [upper, lower]));
  const objects = await readBatchObjects({ ...context, writeEvidence: undefined, batchReader: undefined }, [...ends]);
  return [...objects.values()].includes(null);
}

async function collectChangeEvents(context: RefBackendContext, input: ChangesInput, windows: readonly RefChangeWindow[], readWindow: ChangeWindowReader,
  projectOwner?: OwnerIdentity): Promise<StoreResult<HistoryEntry[]>> {
  const events: RefChangeEvent[] = [];
  for (const window of windows) {
    const captured = await readWindow(window);
    if (captured.status === "refused") return captured;
    const memo = new HistoricalReadMemo();
    const references = await changeWindowReferences(context, captured.result, projectOwner, memo);
    if (references.status === "refused") return references;
    const selected = input.references ? references.result.filter((reference) => input.references?.some((requested) => matchesChangeRestriction(requested, reference))) : references.result;
    const changes = await changeWindowEvents(context, captured.result, selected, window.placements, memo);
    if (changes.status === "refused") return changes;
    events.push(...changes.result);
  }
  return { status: "ok", result: groupChangeBatches(events) };
}
