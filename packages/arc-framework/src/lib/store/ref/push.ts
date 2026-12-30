/** State publication from captured source tips after an initial reconciliation. */

import { RefGitLockError, refGitLockRefusal } from "./git-lock.js";
import { AdvisoryLockTimeoutError } from "../../advisory-lock.js";
import { isGitProcessError } from "../../git/process-error.js";
import { classifyPushOutcome, type PushClassification } from "../../git/push-classification.js";
import type { FamilyId } from "../catalog.js";
import { statePushFamilies, statePushStates, refMovementFamilies, successfulStatePublishes } from "./push-families.js";
import type { PushDestination, PushInput, PushResult, PublishOutcome } from "../sync.js";
import type { StoreResult, StoreRefusal } from "../refusal.js";
import type { RefBackendContext } from "./context.js";
import { readRefDesignation, type RefDesignation, type RefRemoteDesignation } from "./designation.js";
import { resolveRefDesignation, type RefDesignationResolution } from "./designation-first.js";
import { readRefRepository, storeDirectoryVanished, writeRefRepository } from "./repository.js";
import { refSyncTransportRemedy } from "./sync-remedy.js";
import { waitForPushRetry } from "./push-backoff.js";
import { withRefSyncDeadline, refSyncDeadlineExpired, RefSyncDeadlineError, refSyncDeadlineRemedy } from "./sync-deadline.js";
import { pullRefStore } from "./pull.js";
import { displayRemoteAddress } from "../remote-address.js";
import { EffectiveTransportError } from "./effective-transport.js";
import { refTransportTargetFailure } from "./object-fault.js";
import { refPushTarget } from "./fetch-target.js";
import { recordPushTracking, RefPushTrackingDeadlineError, RefPushTrackingLockError } from "./push-tracking.js";
import { capturePushListing, readPushHistoryRefs, pushListingIncludesTracking, type RefPushListing } from "./push-listing.js";
import { excludeBrokenPushRefs, type RefPushExclusion } from "./push-exclusion.js";
import { captureRefCarry, finishRefCarry, pushRefListingWithCarry, type RefCarryPublication } from "./push-carry.js";
import { personalPushAddress, publicationDecision } from "./personal-publication.js";
import { personalRefFamily } from "../personal-answer.js";
import { captureComparisonWitness, sameComparisonSource, type ComparisonWitness } from "./comparison-witness.js";

/** Reconcile first, then publish only a stable listing of this clone's changed refs. */
export async function pushRefStore(context: RefBackendContext, input: PushInput = {}): Promise<StoreResult<PushResult>> {
  const loop: PushLoop = { pulls: [], reconciled: new Set(), pushed: new Set(), retryCount: 0, waitedMs: 0, lastPushMs: 0, states: [], refusals: [] };
  try { return await withRefSyncDeadline(context, "push", (scoped) => publishWithCapturedCarry(scoped, input, loop)); }
  catch (error) { return namedPushRefusal(loop, pushExceptionRefusal(error)); }
}

function pushExceptionRefusal(error: unknown): StoreRefusal {
  if (error instanceof RefPushTrackingLockError) return pushTrackingLockRefusal(error);
  if (error instanceof RefGitLockError) return refGitLockRefusal(error);
  if (error instanceof RefPushTrackingDeadlineError) return { code: "unreachable", class: "recoverable",
    cause: "timeout", condition: error.message, remedy: refSyncDeadlineRemedy("push") };
  if (error instanceof RefSyncDeadlineError) return { code: "unreachable", class: "recoverable",
    cause: "timeout", condition: `${error.message} Unpublished writes remain local.`, remedy: refSyncDeadlineRemedy("push") };
  if (!(error instanceof AdvisoryLockTimeoutError) || error.phase !== "acquire") throw error;
  return { code: "lock-held", class: "recoverable", lock: error.lockPath,
    condition: `The lock remained held for ${error.waitedMs}ms.`,
    remedy: { text: "Wait for the holder to finish or release its lock, then retry the push." } };
}

function namedPushRefusal(loop: PushLoop, refusal: StoreRefusal): StoreResult<PushResult> {
  const remote = loop.destination?.remote;
  return { status: "refused", refusal: remote ? { ...refusal, condition: `Remote ${remote}: ${refusal.condition}` } : refusal };
}

function pushTrackingLockRefusal(error: RefPushTrackingLockError): Extract<StoreRefusal, { code: "lock-held" }> {
  const native = error.cause instanceof RefGitLockError ? refGitLockRefusal(error.cause) : undefined;
  return { code: "lock-held", class: "recoverable", lock: error.lock,
    condition: [error.message, native?.condition].filter(Boolean).join(" "),
    remedy: { text: native
      ? `${native.remedy.text} Retry the push to reconcile the receiver's accepted updates.`
      : "Wait for the local Git writer to release its tracking lock, then retry the push to reconcile the receiver's accepted updates. If the lock is stale, remove it after confirming no writer is active." } };
}

async function publishWithCapturedCarry(context: RefBackendContext, input: PushInput, loop: PushLoop): Promise<StoreResult<PushResult>> {
  try {
    const carry = loop.carry = await captureRefCarry(context, input.carry);
    const result = await publishRefStore(context, loop);
    if (carry && result.status === "ok") result.result.carry = await finishRefCarry(carry);
    return result;
  } catch (error) {
    if (!isGitProcessError(error) || error.kind !== "canceled" || !refSyncDeadlineExpired(context)) throw error;
    return namedPushRefusal(loop, { code: "unreachable", class: "recoverable", cause: "timeout",
      condition: ["The push deadline expired.", error.message, error.diagnosticStderr || error.stderr].filter(Boolean).join("\n"),
      remedy: { text: "Retry the push; the new attempt starts a fresh deadline and reconciles any publication the receiver accepted." } });
  }
}

interface PushLoop {
  carry?: RefCarryPublication;
  destination?: PushDestination;
  pulls: PushResult["pulls"];
  reconciled: Set<FamilyId>; pushed: Set<FamilyId>; retryCount: number; waitedMs: number; lastPushMs: number;
  states: PushResult["states"];
  refusals: RefPushExclusion["failures"];
  personalHeld?: PushResult["personalHeld"];
  pending?: { designation: string; listing: RefPushListing; outcome: Extract<PushClassification, { status: "lost-race" | "by-state" }> };
}

async function publishRefStore(context: RefBackendContext, loop: PushLoop): Promise<StoreResult<PushResult>> {
  const source = context.repository?.source ?? context;
  for (;;) {
    if (refSyncDeadlineExpired(context)) return exhaustedStatePublication(context, loop);
    const bound = await readRefRepository(source);
    let result: StoreResult<PushResult> | "retry";
    try { result = await publishRefAttempt(source, loop); }
    catch (error) { result = await publicationAttemptFailure(context, bound, loop, error); }
    if (result !== "retry") return result;
    await context.operationScope?.refresh();
    loop.retryCount++;
    loop.waitedMs += await waitForPushRetry(context, loop.retryCount, loop.lastPushMs);
  }
}

async function publicationAttemptFailure(context: RefBackendContext, bound: RefBackendContext, loop: PushLoop,
  error: unknown): Promise<StoreResult<PushResult> | "retry"> {
  if (error instanceof EffectiveTransportError) return failedPublicationAttempt(bound, loop, refTransportTargetFailure(displayRemoteAddress(error.message)));
  if (await storeDirectoryVanished(bound, error)) return "retry";
  if (error instanceof RefSyncDeadlineError) return failedPublicationAttempt(context, loop, { code: "unreachable", class: "recoverable",
    cause: "timeout", condition: `${error.message} Unpublished writes remain local.`, remedy: refSyncDeadlineRemedy("push") });
  if (!context.syncDeadline?.signal.aborted || !isGitProcessError(error) || error.kind !== "canceled") throw error;
  return failedPublicationAttempt(context, loop, pushOutcomeFailure(bound, { status: "unreachable", cause: "timeout",
    message: `The push deadline expired while running Git; retry to reconcile any writes the receiver accepted. ${error.message}` }));
}

async function publishRefAttempt(context: RefBackendContext, loop: PushLoop): Promise<StoreResult<PushResult> | "retry"> {
  const source = context.repository?.source ?? context;
  loop.personalHeld = undefined;
  const resolved = await resolveRefDesignation(context), { designation } = resolved;
  if (resolved.states.some(({ status }) => status !== "move-unfinished") || resolved.pulls.length) return stoppedRefPublication(context, loop, resolved);
  const remote = designation.pushes[0];
  if (!remote) return { status: "ok", result: { states: statePushStates([{ status: "no-remote" }], await context.identity()), pulls: loop.pulls, publishes: [] } };
  // a retry to the same remote keeps the address an accepted push already reached
  if (loop.destination?.remote !== remote.name) loop.destination = { remote: remote.name };
  const { pulled, merged } = await pullPushBasis(source, remote.name, loop);
  if (pulled.status === "refused") return namedPushRefusal(loop, pulled.refusal);
  loop.pulls.push(...pulled.result.pulls);
  const result: PushResult = { ...pulled.result, states: statePushStates(pulled.result.states, await context.identity()), pulls: loop.pulls, publishes: [], destination: loop.destination };
  loop.states = result.states;
  if (result.states.some(({ status }) => status === "moved")) return { status: "ok", result };
  const failedPull = pulled.result.pulls.find((pull) => pull.status === "failed" && (pull.role === "state"
    || pull.failure.code === "unreachable" && pull.failure.cause === "timeout"));
  if (failedPull?.status === "failed") return failedStatePublication(context, result, failedPull.failure, loop);
  if (loop.pending && !loop.pending.listing.changes.some(({ ref }) => ref.startsWith("refs/arc/user/"))) {
    const unsettled = settlePushRejection(loop, designation, merged);
    if (unsettled) return failedStatePublication(context, result, pushOutcomeFailure(context, unsettled), loop);
  }
  context = await writeRefRepository(context);
  return publishCapturedState(context, remote, designation, result, loop, merged, pulled.result.pulls);
}

async function publishCapturedState(context: RefBackendContext, remote: RefRemoteDesignation, designation: RefDesignation,
  result: PushResult, loop: PushLoop, merged: ReadonlyMap<string, string>, pulls: PushResult["pulls"]): Promise<StoreResult<PushResult> | "retry"> {
  const identity = await context.identity();
  const notices = pulls.filter((pull) => pull.remote === remote.name && pull.role === "state").flatMap(({ notices }) => notices);
  const refused = notices.filter((notice) => notice.kind === "history-diverged");
  const blocked = new Set(notices.filter((notice) => notice.kind === "namespace-corrupt" || notice.kind === "end-pending" || notice.kind === "tracking-update-failed").map(({ ref }) => ref));
  const { listing: captured, held, address } = await capturePushListing(context, remote, identity, new Set(refused.map(({ ref }) => ref)), blocked);
  if (held) result.personalHeld = loop.personalHeld = held;
  const unsettled = settlePushRejection(loop, designation, merged);
  if (unsettled) return failedStatePublication(context, result, pushOutcomeFailure(context, unsettled), loop);
  const divergence = refused.find((notice) => captured.changes.some(({ ref }) => ref === notice.ref));
  if (divergence?.kind === "history-diverged") return failedStatePublication(context, result, {
    code: "refused", class: "terminal", message: `Unpublished writes remain on ${divergence.ref}, whose remote history diverged.`,
    condition: divergence.condition, remedy: divergence.remedy,
  }, loop);
  const excluded = await excludeBrokenPushRefs(context, captured, notices.filter(notice =>
    !("ref" in notice && held?.families.some(family => family === personalRefFamily(notice.ref, identity))))), listing = excluded.listing;
  loop.refusals = excluded.failures;
  const outcome = await publishCheckedListing(context, remote, designation, listing, merged, loop, { address, held });
  result.destination = loop.destination;
  if (typeof outcome === "object" && "code" in outcome) {
    loop.refusals = [];
    return failedStatePublication(context, result, outcome, loop);
  }
  if (outcome === "retry") return "retry";
  if (outcome.status === "lost-race") return "retry";
  if (outcome.status === "by-state") {
    loop.pending = { designation: JSON.stringify(designation), listing, outcome };
    return "retry";
  }
  if (outcome.status !== "ok") return failedStatePublication(context, result, pushOutcomeFailure(context, outcome), loop);
  result.publishes = [...refusedStatePublishes(loop), ...successfulStatePublishes(unrefusedFamilies(await context.identity(), loop),
    loop.reconciled, loop.pushed, loop.retryCount, loop.waitedMs)];
  return { status: "ok", result };
}

async function stoppedRefPublication(context: RefBackendContext, loop: PushLoop,
  resolution: RefDesignationResolution): Promise<StoreResult<PushResult>> {
  const pulled = resolution.designation.remotes.some(({ role }) => role === "read")
    ? await pullRefStore(context, {}, undefined, undefined, resolution)
    : { status: "ok" as const, result: { states: resolution.states, pulls: resolution.pulls } };
  if (pulled.status === "refused") return pulled;
  return { status: "ok", result: { states: statePushStates(pulled.result.states, await context.identity()),
    pulls: [...loop.pulls, ...pulled.result.pulls], publishes: [] } };
}

function settlePushRejection(loop: PushLoop, designation: RefDesignation, incoming: ReadonlyMap<string, string>) {
  const pending = loop.pending;
  loop.pending = undefined;
  const refusal = !pending?.listing.changes.some(({ ref }) => loop.personalHeld?.families.some(
    family => family === personalRefFamily(ref, loop.personalHeld?.identity ?? null))) && pending?.designation === JSON.stringify(designation)
    && pending.listing.changes.every(({ ref }) => incoming.get(ref) === pending.listing.tracking.get(ref)) ? pending.outcome : null;
  if (pending && !refusal && loop.carry) loop.carry.unattributed = undefined;
  return refusal;
}

type StatePushFailure = Extract<PublishOutcome, { status: "failed" }>["failure"];

async function failedStatePublication(context: RefBackendContext, result: PushResult, failure: StatePushFailure,
  loop: PushLoop): Promise<StoreResult<PushResult>> {
  const families = unrefusedFamilies(await context.identity(), loop);
  return { status: "ok", result: { ...result, publishes: [...refusedStatePublishes(loop), ...families.length ? [{ status: "failed" as const, families, failure,
    retryCount: loop.retryCount, waitedMs: loop.waitedMs }] : []] } };
}

function unrefusedFamilies(identity: string | null, loop: PushLoop): FamilyId[] {
  const refused = new Set(loop.refusals.flatMap(({ families }) => families));
  return statePushFamilies(identity).filter((family) => !refused.has(family)
    && !loop.personalHeld?.families.some(held => held === family));
}

function refusedStatePublishes(loop: PushLoop): PublishOutcome[] {
  return loop.refusals.flatMap(({ families, failure }) => {
    const remaining = families.filter(family => !loop.personalHeld?.families.some(held => held === family));
    return remaining.length ? [{ status: "failed" as const, families: remaining, failure, retryCount: loop.retryCount, waitedMs: loop.waitedMs }] : [];
  });
}

function pushOutcomeFailure(context: RefBackendContext, outcome: Exclude<PushClassification, { status: "ok" }>): StatePushFailure {
  if (outcome.status === "not-started") return { code: "command-line-capacity", class: "recoverable", condition: outcome.message,
    remedy: { text: "Keep this clone's complete pending state and retry the same atomic push with a transport that can carry its command line; native Windows bulk publication needs the transport capacity repair." } };
  return outcome.status === "unreachable"
    ? { code: "unreachable", class: "recoverable", cause: outcome.cause,
      condition: outcome.message || "The state push could not reach its receiver.",
      remedy: refSyncTransportRemedy(context, "push", outcome.cause === "timeout") }
    : { code: "refused", class: "terminal", message: outcome.message || "The receiver refused the state push.",
      condition: "The receiver refused publication; all unaccepted writes remain local.",
      remedy: { text: outcome.status === "refused" && outcome.reason === "atomic-unsupported"
        ? "Enable atomic pushes on the receiver, then retry the push." : "Repair the reported receiver policy or hook and retry the push." } };
}

async function publishCheckedListing(context: RefBackendContext, remote: RefRemoteDesignation, designation: RefDesignation,
  listing: RefPushListing, merged: ReadonlyMap<string, string>, loop: PushLoop, personal: { address?: string; held?: PushResult["personalHeld"] }):
  Promise<PushClassification | "retry" | StatePushFailure> {
  const source = context.repository?.source ?? context;
  const stillDesignated = async () => JSON.stringify(await readRefDesignation(source)) === JSON.stringify(designation);
  const designatedTarget = async () => {
    const target = await refPushTarget(context, remote, designation);
    return await stillDesignated() ? target : null;
  };
  if (!await pushListingIncludesTracking(context, listing, merged)) return "retry";
  if (listing.changes.length === 0) return await stillDesignated() ? { status: "ok", message: "" } : "retry";
  const address = personal.address ?? await personalPushAddress(context, remote);
  if (typeof address !== "string") return address;
  const target = await designatedTarget();
  if (target === null) return "retry";
  // the pointer only adds a clause to the report, so a setting that can't be read doesn't hold back state
  const pointer = await context.backingRepository().catch(() => null);
  const destination = { remote: remote.name, address: displayRemoteAddress(address),
    ...pointer && pointer !== remote.url ? { backingPointer: displayRemoteAddress(pointer) } : {} };
  return publishListing(context, remote, target, listing, loop,
    async () => await pushListingIncludesTracking(context, listing, merged) && await designatedTarget() === target,
    address, destination, personal.held?.reason);
}

async function publishListing(context: RefBackendContext, remote: RefRemoteDesignation, target: string, listing: RefPushListing, loop: PushLoop,
  admitState: () => Promise<boolean>, address: string, destination: PushDestination, heldReason?: NonNullable<PushResult["personalHeld"]>["reason"]): Promise<PushClassification | "retry"> {
  const families = new Map<string, FamilyId[]>();
  for (const change of listing.changes) families.set(change.ref,
    await refMovementFamilies(context, change.ref, listing.tracking.get(change.ref) ?? null, change.next));
  const changes = listing.changes.map((change) => /^refs\/arc\/(?:history\/)?(?:work|cohort)\//u.test(change.ref)
    ? { ...change, expected: listing.tracking.get(change.ref) ?? null } : change);
  const identity = await context.identity();
  const expected = heldReason ?? (changes.some(({ ref }) => personalRefFamily(ref, identity)) ? "publish" : undefined);
  let witness: ComparisonWitness | null = null;
  const admit = async () => {
    if (!await admitState()) return false;
    const captured = await captureComparisonWitness(context, remote, undefined, true, target);
    if (!captured || captured.commonDir !== context.repository?.commonDir || captured.gitDir !== context.repository.gitDir) return false;
    if (captured.source.pushUrls?.length !== 1 || captured.source.pushUrls[0] !== address) return false;
    if (witness && !sameComparisonSource(witness.source, captured.source)) return false;
    witness = captured;
    if (!await admitState()) return false;
    return identity === null || expected === undefined || (await publicationDecision(context, identity, address)).reason === expected;
  };
  const started = context.clock().getTime();
  const outcome = await pushRefListingWithCarry(context, remote.name, target, changes, loop.carry, admit);
  loop.lastPushMs = Math.max(0, context.clock().getTime() - started);
  if (outcome === null) return "retry";
  if (outcome.status === "refs") for (const row of outcome.refs) {
    const accepted = families.get(row.ref);
    if (row.status !== "ok" || accepted === undefined) continue;
    loop.destination = destination;
    for (const family of accepted) loop.pushed.add(family);
  }
  await recordPushTracking(context, remote.name, listing, outcome, witness);
  return classifyPushOutcome(outcome);
}

async function pullPushBasis(context: RefBackendContext, remote: string, loop: PushLoop) {
  let merged: ReadonlyMap<string, string> = new Map();
  const physical = await readRefRepository(context);
  const history = await readPushHistoryRefs(physical, remote, await context.identity());
  const pulled = await pullRefStore(context, { history }, (name, incoming) => { if (name === remote) merged = incoming; },
    async (physical, ref, before, after) => { for (const family of await refMovementFamilies(physical, ref, before, after)) loop.reconciled.add(family); });
  return { pulled, merged };
}

async function exhaustedStatePublication(context: RefBackendContext, loop: PushLoop): Promise<StoreResult<PushResult>> {
  const result: PushResult = { states: statePushStates(loop.states, await context.identity()), pulls: loop.pulls, publishes: [], destination: loop.destination,
    ...loop.personalHeld ? { personalHeld: loop.personalHeld } : {} };
  return failedStatePublication(context, result, { code: "retries-exhausted", class: "recoverable",
    retryCount: loop.retryCount, waitedMs: loop.waitedMs,
    condition: "The push deadline expired between attempts; unpublished writes remain local.",
    remedy: { text: "Retry the push; it will fetch and reconcile the saved writes first." } }, loop);
}

async function failedPublicationAttempt(context: RefBackendContext, loop: PushLoop, failure?: StatePushFailure): Promise<StoreResult<PushResult>> {
  context = await readRefRepository(context);
  const result: PushResult = { states: statePushStates(loop.states, await context.identity()), pulls: loop.pulls, publishes: [], destination: loop.destination,
    ...loop.personalHeld ? { personalHeld: loop.personalHeld } : {} };
  return failedStatePublication(context, result, failure ?? pushOutcomeFailure(context, { status: "unreachable", cause: "timeout",
    message: "The push deadline expired while running Git; retry to reconcile any writes the receiver accepted." }), loop);
}
