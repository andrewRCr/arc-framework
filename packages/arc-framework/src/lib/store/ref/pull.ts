/** State acquisition through independently reported remote fetches. */

import { canonicalize } from "../../kernel/canonical/canonical-json.js";
import type { FetchOutcome } from "../../git/fetch.js";
import type { RemoteFailureReason } from "../../kernel/index.js";
import { AdvisoryLockTimeoutError } from "../../advisory-lock.js";
import { isGitProcessError } from "../../git/process-error.js";
import { FAMILY_IDS, type FamilyId } from "../catalog.js";
import { pullChannel, type PullEvent } from "../diagnostics.js";
import { FAMILY_REGISTRY } from "../registry.js";
import type { PullInput, PullResult, PullOutcome, PullNotice, SyncState } from "../sync.js";
import type { StoreResult } from "../refusal.js";
import type { RefBackendContext } from "./context.js";
import { type RefDesignation, type RefRemoteDesignation } from "./designation.js";
import { resolveRefDesignation, type RefDesignationResolution } from "./designation-first.js";
import { storeDirectoryVanished, writeRefRepository } from "./repository.js";
import { refSyncTransportRemedy } from "./sync-remedy.js";
import { RefSyncDeadlineError, refSyncDeadlineRemedy, refSyncCleanupContext, withRefSyncDeadline } from "./sync-deadline.js";
import { adoptSourceProjectIdentity } from "./adopt-source-project.js";
import { fetchRefRemote } from "./fetch.js";
import { EffectiveTransportError } from "./effective-transport.js";
import { refTransportTargetFailure } from "./object-fault.js";
import { localFetchObjectFailure } from "./fetch-local-loss.js";
import { releaseEndedRefKeepers } from "./fetch-seen-ended.js";
import { RefGitLockError, refGitLockRefusal } from "./git-lock.js";
import { RefFetchRefusalError } from "./fetch-completeness.js";
import { withLifecycleEvidence } from "./sync-lifecycle-evidence.js";
import { readSyncRefs } from "./sync-graph.js";
import type { RefMergeOptions } from "./sync-merge.js";
import { mergePulledRefState, captureFetchedHistories, isWithheld } from "./sync-pull-lifecycle.js";
import { recordPersonalComparison } from "../personal-comparison.js";
import type { UnansweredPersonalHold } from "../personal-report.js";
import { observePersonalComparison } from "./personal-pull.js";
import { isStateRef } from "./manifest.js";
import { FORWARDING_REF, readForwardingRecord, forwardingFollowRemedy, readSourceForwardingRemedy } from "./forwarding-record.js";

/** Fetch only explicitly designated state sources into this store's tracking namespace. */
export async function pullRefStore(context: RefBackendContext, input: PullInput = {},
  onMerged?: (remote: string, incoming: ReadonlyMap<string, string>) => void, onApplied?: RefMergeOptions["onApplied"], resolution?: RefDesignationResolution): Promise<StoreResult<PullResult>> {
  try { return await withRefSyncDeadline(context, "pull", (scoped) => pullRefStoreOnce(scoped, input, onMerged, onApplied, new Map(), resolution)); }
  catch (error) {
    if (error instanceof RefGitLockError) return { status: "refused", refusal: refGitLockRefusal(error) };
    if (error instanceof RefSyncDeadlineError) return { status: "refused", refusal: { code: "unreachable", class: "recoverable",
      cause: "timeout", condition: `${error.message} Earlier ref merges remain applied.`, remedy: refSyncDeadlineRemedy(context.syncDeadline?.operation ?? "pull") } };
    // A nested pull shares the publisher's deadline and its lock-recovery boundary.
    if (!(error instanceof AdvisoryLockTimeoutError) || error.phase !== "acquire" || context.syncDeadline) throw error;
    return { status: "refused", refusal: { code: "lock-held", class: "recoverable", lock: error.lockPath,
      condition: `The lock remained held for ${error.waitedMs}ms.`,
      remedy: { text: "Wait for the holder to finish or release its lock, then retry the pull; earlier ref merges remain applied." } } };
  }
}

async function pullRefStoreOnce(context: RefBackendContext, input: PullInput,
  onMerged?: (remote: string, incoming: ReadonlyMap<string, string>) => void, onApplied?: RefMergeOptions["onApplied"],
  retained = new Map<string, PullAttemptObservations>(), resolution?: RefDesignationResolution): Promise<StoreResult<PullResult>> {
  const resolved = resolution ?? await resolveRefDesignation(context);
  const { designation } = resolved;
  const states = [...resolved.states];
  const sources = designation.remotes.filter(({ role }) => role === "read" || role === "push" && states.every(({ status }) => status === "move-unfinished") && !resolved.pulls.length);
  if (!sources.length) return { status: "ok", result: { states, pulls: resolved.pulls } };
  context = withLifecycleEvidence(await writeRefRepository(context));
  const identity = await context.identity();
  const families = FAMILY_IDS.filter((family) => family !== "project-machinery" && family !== "constitution"
    && (identity !== null || FAMILY_REGISTRY[family].scope !== "identity"));
  const pulls: PullOutcome[] = [...resolved.pulls];
  for (const remote of sources) {
    const observed = retained.get(remote.name) ?? { notices: [], changed: false };
    retained.set(remote.name, observed);
    const outcome = await pullRemote(context, input, designation, remote, families, onMerged, onApplied, observed);
    if (outcome === "restart") {
      await context.operationScope?.refresh();
      return pullRefStoreOnce({ ...(context.repository?.source ?? context), syncDeadline: context.syncDeadline },
        input, onMerged, onApplied, retained);
    }
    if ("refusal" in outcome) return outcome;
    if ("state" in outcome) {
      states.push(outcome.state);
      if (outcome.partial) pulls.push(outcome.partial);
      continue;
    }
    pulls.push(outcome);
    if (timedOutPull(outcome)) break;
  }
  const result = { states, pulls };
  rememberComparedPublisher(result, retained);
  return { status: "ok", result };
}

function rememberComparedPublisher(result: PullResult, retained: ReadonlyMap<string, PullAttemptObservations>): void {
  const publisher = result.pulls.find(outcome => outcome.status !== "failed" && outcome.role === "state");
  const question = publisher && retained.get(publisher.remote)?.question;
  if (question) recordPersonalComparison(result, question);
}

async function pullRemote(context: RefBackendContext, input: PullInput, designation: RefDesignation,
  remote: RefRemoteDesignation, families: FamilyId[],
  onMerged: ((remote: string, incoming: ReadonlyMap<string, string>) => void) | undefined,
  onApplied: RefMergeOptions["onApplied"], observed: PullAttemptObservations): Promise<PullOutcome | ForwardedPull | RefusedPull | "restart"> {
  const notices = observed.notices;
  const common = remotePullScope(remote, families, notices);
  try {
    const prefix = `refs/arc-remotes/${remote.name}/`;
    const fetched = await fetchRefRemote(context, remote, designation, input.history, context.syncDeadline?.signal, input.personalQuestion);
    notices.push(...fetched.notices);
    const followDue = fetched.observation?.tracking.has(`${prefix}${FORWARDING_REF.slice("refs/arc/".length)}`) ?? false;
    if (fetched.status === "unreachable") return await failedFetchPull(context, common, fetched, "The state fetch failed.", followDue);
    const { previous, tracking: fetchedTips, keepers } = fetched.observation;
    observed.question = undefined;
    const forwarded = await readRemoteForwarding(context, common,
      fetchedTips.get(`${prefix}${FORWARDING_REF.slice("refs/arc/".length)}`));
    if (forwarded) return forwarded;
    observed.changed ||= fetched.refs.some(({ flag }) => flag !== "=");
    const adopted = await adoptSourceProjectIdentity(context, remote, designation);
    if (adopted.status === "refused") return adoptionFailure(common, adopted.refusal);
    observed.changed ||= adopted.result;
    const { incoming, refused } = fetchedSource(prefix, fetchedTips, fetched.notices);
    const seenPrefix = `refs/arc/tmp/seen/${remote.name}/`;
    const releasable = new Map([...keepers].filter(([ref]) => !refused.has(`refs/arc/${ref.slice(seenPrefix.length)}`)));
    captureFetchedHistories(incoming, input.history ?? [], remote.name, fetched);
    const withheld = withholdRefs(incoming, refused, previous);
    const merged = remote.role === "push" ? await mergePulledRefState(context, incoming, designation, remote, input.history ?? [], {
      withheld, lock: context.lock, onObserved: (reported) => { notices.push(...reported); },
      onCompared: await observePersonalComparison(context, remote.name, fetched.observation, notices, question => { observed.question = question; }),
      onApplied: async (physical, ref, before, after, applied) => {
        observed.changed = true;
        notices.push(...applied); await onApplied?.(physical, ref, before, after, applied);
      },
    }, previous) : null;
    if (merged?.status === "restart") return "restart";
    if (merged?.status === "fetch-failed") return await failedFetchPull(context, common, merged.fetched, "The history fetch failed.", followDue);
    await finishRemoteComparison(context, remote, incoming, withheld, releasable, merged, notices, onMerged);
    return { ...common, notices: uniqueNotices([...notices, ...merged?.notices ?? []]),
      status: observed.changed || merged?.changed ? "pulled" : "noop" };
  } catch (error) { return remotePullFailure(context, common, error); }
}

async function finishRemoteComparison(context: RefBackendContext, remote: RefRemoteDesignation, incoming: Map<string, string>,
  withheld: ReadonlyMap<string, string>, releasable: ReadonlyMap<string, string>,
  merged: Extract<Awaited<ReturnType<typeof mergePulledRefState>>, { status: "complete" }> | null,
  notices: PullNotice[], onMerged: ((remote: string, incoming: ReadonlyMap<string, string>) => void) | undefined): Promise<void> {
  if (!merged) return releaseEndedRefKeepers(context, remote.name, incoming, releasable, true);
  const applied = new Map([...incoming].filter(([ref]) => !isWithheld(ref, incoming, withheld)));
  await releaseEndedRefKeepers(context, remote.name, applied, releasable);
  onMerged?.(remote.name, applied);
  if (pullChannel.hasSubscribers) {
    // merge callbacks and the completed result can report the same notice
    const reported = new Set([...notices, ...merged.notices]);
    pullChannel.publish({ remote: remote.name, incomingRefs: [...incoming.keys()],
      notices: structuredClone([...reported]), session: null } satisfies PullEvent);
  }
}

async function remotePullFailure(context: RefBackendContext, common: PullScope, error: unknown): Promise<PullOutcome | "restart"> {
  if (error instanceof RefFetchRefusalError) return { ...common,
    notices: uniqueNotices([...common.notices, ...error.notices]), status: "failed", failure: error.failure };
  if (error instanceof EffectiveTransportError) return { ...common, status: "failed", failure: refTransportTargetFailure(error.message) };
  if (await storeDirectoryVanished(context, error)) return "restart";
  return timedOutRemotePull(context, common, error, common.remote);
}

/** The per-remote failure arm is terminal; recoverable adoption stops retain their store-level route. */
function adoptionFailure(common: PullScope, refusal: RefusedPull["refusal"]): Extract<PullOutcome, { status: "failed" }> | RefusedPull {
  if (refusal.class === "recoverable") return { status: "refused", refusal };
  return { ...common, status: "failed", failure: { code: "refused", class: "terminal",
    message: "The read source was fetched, but its project identity could not be adopted.",
    condition: refusal.condition, remedy: refusal.remedy } };
}

/** A remote pull the deadline ended, whether it aborted a Git call or cut a lock wait short; any other failure propagates. */
async function timedOutRemotePull(context: RefBackendContext, common: PullScope, error: unknown, remote: string): Promise<PullOutcome> {
  const waiting = error instanceof RefSyncDeadlineError;
  if (!waiting && (!context.syncDeadline?.signal.aborted || !isGitProcessError(error) || error.kind !== "canceled")) throw error;
  const observation = refSyncCleanupContext(context);
  const ref = `refs/arc-remotes/${remote}/${FORWARDING_REF.slice("refs/arc/".length)}`;
  const followDue = (await readSyncRefs(observation, ref)).has(ref);
  if (error instanceof RefSyncDeadlineError) {
    return failedRemotePull(common, transportFailure(context, "timeout", `${error.message} Earlier merges remain applied.`, refSyncDeadlineRemedy(context.syncDeadline?.operation ?? "pull")), followDue);
  }
  return failedRemotePull(common, transportFailure(context, "timeout", `The pull deadline expired while applying fetched state; earlier merges remain applied. ${error.message}`), followDue);
}

/** The fetched state refs a merge reads, less each one whose fetch drew a notice. */
function fetchedSource(prefix: string, tips: ReadonlyMap<string, string>, notices: readonly PullNotice[]): { incoming: Map<string, string>; refused: Set<string> } {
  const refused = new Set(notices.flatMap((notice) => "ref" in notice ? [notice.ref] : []));
  const incoming = new Map([...tips].map(([ref, tip]): [string, string] => [`refs/arc/${ref.slice(prefix.length)}`, tip])
    .filter(([ref]) => isStateRef(ref) && !refused.has(ref)));
  return { incoming, refused };
}

/** A ref whose fetch drew a notice still stands, for end detection, where it stood before the fetch; merges leave it. */
function withholdRefs(incoming: Map<string, string>, refused: ReadonlySet<string>, previous: ReadonlyMap<string, string>): Map<string, string> {
  const withheld = new Map([...refused].flatMap((ref) => {
    const tip = previous.get(ref);
    return tip && isStateRef(ref) && !incoming.has(ref) ? [[ref, tip] as const] : [];
  }));
  for (const [ref, tip] of withheld) incoming.set(ref, tip);
  return withheld;
}

type PullScope = Pick<Extract<PullOutcome, { status: "pulled" | "noop" }>, "remote" | "role" | "families" | "notices">;

function remotePullScope(remote: RefRemoteDesignation, families: FamilyId[], notices: PullNotice[]): PullScope {
  return { remote: remote.name, role: remote.role === "read" ? "read" : "state",
    families: remote.role === "read" ? families.filter(family => FAMILY_REGISTRY[family].scope !== "identity") : families, notices };
}

async function readRemoteForwarding(context: RefBackendContext, common: PullScope, tip: string | undefined): Promise<PullOutcome | ForwardedPull | null> {
  const forwarding = await readForwardingRecord(context, tip, common.remote);
  if (forwarding.status === "refused") return { ...common, status: "failed", failure: { code: "refused", class: "terminal",
    message: forwarding.refusal.condition, condition: forwarding.refusal.condition, remedy: forwarding.refusal.remedy } };
  if (!forwarding.result) return null;
  const remedy = forwardingFollowRemedy(common.remote);
  if (common.role === "read") {
    const condition = `Read source ${common.remote} carries ${FORWARDING_REF}; its state moved.`;
    return { ...common, status: "failed", failure: { code: "refused", class: "terminal", message: condition, condition,
      remedy: readSourceForwardingRemedy(common.remote) } };
  }
  return { state: { status: "moved", remote: common.remote, remedy },
    ...(common.notices.length ? { partial: { ...common, status: "noop" as const } } : {}) };
}

type PullFailure = Extract<PullOutcome, { status: "failed" }>["failure"];

async function failedFetchPull(context: RefBackendContext, common: PullScope, fetched: Extract<FetchOutcome, { status: "unreachable" }>,
  fallback: string, followDue: boolean): Promise<PullOutcome> {
  const failure = await localFetchObjectFailure(context, fetched)
    ?? transportFailure(context, fetched.cause, fetched.stderr || fallback);
  return failedRemotePull(common, failure, followDue);
}

function transportFailure(context: RefBackendContext, cause: RemoteFailureReason, condition: string,
  remedy = refSyncTransportRemedy(context, context.syncDeadline?.operation ?? "pull")): PullFailure {
  return { code: "unreachable", class: "recoverable", cause, condition, remedy };
}

function failedRemotePull(common: PullScope, failure: PullFailure, followDue = false): PullOutcome {
  return { ...common, notices: uniqueNotices(common.notices), status: "failed", failure: { ...failure,
    remedy: followDue ? { text: `${failure.remedy.text} A forwarding record remains recorded for ${common.remote}; bring in the tracked pointer's change and run arc store migrate.`,
      argv: ["arc", "store", "migrate"] } : failure.remedy,
  } };
}

function timedOutPull(outcome: PullOutcome): boolean {
  return outcome.status === "failed" && outcome.failure.code === "unreachable" && outcome.failure.cause === "timeout";
}

interface PullAttemptObservations { notices: PullNotice[]; changed: boolean; question?: UnansweredPersonalHold }

type RefusedPull = Extract<StoreResult<never>, { status: "refused" }>;
interface ForwardedPull { state: Extract<SyncState, { status: "moved" }>; partial?: PullOutcome }

function uniqueNotices(notices: readonly PullNotice[]): PullNotice[] {
  const refused = new Set(notices.flatMap((notice) => notice.kind === "history-diverged" || notice.kind === "tracking-update-failed" ? [notice.ref] : []));
  return [...new Map(notices.filter((notice) => notice.kind !== "end-pending" || !refused.has(notice.ref))
    .map((notice) => [canonicalize(notice), notice])).values()];
}
