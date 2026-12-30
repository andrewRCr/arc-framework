/** Explicit state-only fetches into an isolated tracking namespace. */

import { refSyncCleanupContext } from "./sync-deadline.js";
import { personalComparisonAddress } from "./personal-pull.js";
import { personalFamilyRefs } from "../personal-answer.js";
import type { Slug } from "../../kernel/schema/slug.js";
import type { PullNotice } from "../sync.js";
import { refFetchArgs, refFetchNegotiation, refFetchTarget } from "./fetch-target.js";
import { checkRefFetchUpdates } from "./fetch-check.js";
import { readRefFetchBasis, finishRefFetchBasis, withRefFetchKeepers, type RefFetchBasis } from "./fetch-seen.js";
import { readSyncRefs } from "./sync-graph.js";
import type { HistoryRef } from "../refusal.js";
import { parseFetchPorcelain, type FetchOutcome } from "../../git/fetch.js";
import { isCompletedGitFailure, isGitProcessError, normalizeGitRejection } from "../../git/process-error.js";
import { PASSIVE_REMOTE_INTERACTION } from "../../git/remote-ref-reader.js";
import type { RefBackendContext } from "./context.js";
import type { RefDesignation, RefRemoteDesignation } from "./designation.js";
import { refFetchNeedsCompleteness, missingRefFetchObjects, combineRefFetchOutcomes, RefFetchIncompleteError, RefFetchRefusalError } from "./fetch-completeness.js";
import { EffectiveTransportError, resolveTransport } from "./effective-transport.js";
import { refTransportTargetFailure } from "./object-fault.js";

type RefFetchResult = FetchOutcome & { notices: PullNotice[] };
/** Maps captured with one acquisition while its keeper lease is held. */
export interface RefFetchObservation {
  previous: ReadonlyMap<string, string>; tracking: ReadonlyMap<string, string>; keepers: ReadonlyMap<string, string>;
  personalAddress?: string;
}
/** Successful acquisition requires captured evidence; a completed failed acquisition may lack it. */
export type RefFetchOutcome =
  | Extract<RefFetchResult, { status: "refs" }> & { observation: RefFetchObservation }
  | Extract<RefFetchResult, { status: "unreachable" }> & {
  /** Ephemeral evidence captured with this fetch's keeper lease, never a later sibling's listing. */
  observation: RefFetchObservation | null;
};

/** Fetch registered state and explicitly requested history without configured refmaps or code negotiation. */
export async function fetchRefRemote(context: RefBackendContext, remote: RefRemoteDesignation,
  designation: RefDesignation, history: readonly HistoryRef[] = [], signal?: AbortSignal, personalQuestion = false): Promise<RefFetchOutcome> {
  const identity = remote.role === "read" ? null : await context.identity();
  const patterns = ["refs/arc/work/*", "refs/arc/cohort/*", "refs/arc/archive/*", "refs/arc/project/*",
    ...identity ? [`refs/arc/user/${identity}/personal*`, `refs/arc/user/${identity}/claims*`] : [],
    ...new Set(history.map((ref) => `${ref}*`))];
  return fetchRefPatterns(context, remote, designation, patterns, identity, signal, personalQuestion && remote.role === "push");
}

/** Fetch a discovered set of histories without changing the namespace snapshot being reconciled. */
export async function fetchRefHistories(context: RefBackendContext, remote: RefRemoteDesignation,
  designation: RefDesignation, history: readonly HistoryRef[], signal?: AbortSignal): Promise<RefFetchOutcome> {
  return fetchRefPatterns(context, remote, designation, [...new Set(history.map((ref) => `${ref}*`))],
    remote.role === "read" ? null : await context.identity(), signal);
}

/** Hold the keeper lease across basis capture, the remote fetch, and release, bounded by the sync deadline.
 * A sibling outwaiting its remaining deadline receives RefSyncDeadlineError with refSyncDeadlineRemedy's retry remedy.
 */
async function fetchRefPatterns(context: RefBackendContext, remote: RefRemoteDesignation, designation: RefDesignation,
  patterns: readonly string[], identity: Slug | null, signal?: AbortSignal, personalQuestion = false): Promise<RefFetchOutcome> {
  const negotiation = await refFetchNegotiation(context, identity);
  return withRefFetchKeepers(context, remote.name, async () => {
    const tracking = `refs/arc-remotes/${remote.name}/`, seen = `refs/arc/tmp/seen/${remote.name}/`;
    // the identity's own tips join this listing by name, so asking adds two rows however much work the store holds
    const own = personalQuestion && identity ? personalFamilyRefs(identity) : [];
    const previous = await readSyncRefs(context, [tracking, ...own]);
    const local = new Map<string, string>();
    for (const ref of own) {
      const tip = previous.get(ref);
      if (tip !== undefined && previous.delete(ref)) local.set(ref, tip);
    }
    const basis = await readRefFetchBasis(context, remote.name, patterns);
    const personalAddress = await personalComparisonAddress(context, remote, identity, local, basis);
    const fetched = await fetchKeptRefPatterns(context, remote, designation, patterns, negotiation, basis, signal);
    let tips: Map<string, string>;
    try { tips = await readSyncRefs(refSyncCleanupContext(context), [tracking, seen]); }
    catch (error) {
      if (fetched.status !== "unreachable" || !fetched.completedFailure
        || !isGitProcessError(error) || !isCompletedGitFailure(error)) throw error;
      return { ...fetched, observation: null };
    }
    return { ...fetched, observation: {
      ...(personalAddress ? { personalAddress } : {}),
      previous: new Map([...previous].map(([ref, tip]) => [`refs/arc/${ref.slice(tracking.length)}`, tip])),
      tracking: new Map([...tips].filter(([ref]) => ref.startsWith(tracking))),
      keepers: new Map([...tips].filter(([ref]) => ref.startsWith(seen))),
    } };
  });
}

async function fetchKeptRefPatterns(context: RefBackendContext, remote: RefRemoteDesignation, designation: RefDesignation,
  patterns: readonly string[], negotiation: readonly string[], basis: RefFetchBasis, signal?: AbortSignal): Promise<RefFetchResult> {
  const target = await refFetchTarget(context, remote, designation);
  const args = refFetchArgs(remote.name, negotiation, target);
  const input = patterns.map((pattern) => `${pattern}:refs/arc-remotes/${remote.name}/${pattern.slice("refs/arc/".length)}\n`).join("");
  let retainBasis = false;
  try {
    let fetched = await runRefFetch(context, args, input, signal);
    const notices = await checkRefFetchUpdates(context, remote, designation, fetched.outcome, basis, fetched.failed);
    if (fetched.outcome.status === "refs" && await needsCompleteFetch(context, remote.name, notices)
      && (await missingRefFetchObjects(context, fetched.outcome)).length) {
      const at = args.indexOf("fetch");
      const repaired = await runRefFetch(context, [...args.slice(0, at + 1), "--refetch", ...args.slice(at + 1)], input, signal);
      notices.push(...await checkRefFetchUpdates(context, remote, designation, repaired.outcome, basis, repaired.failed));
      const outcome = combineRefFetchOutcomes(fetched.outcome, repaired.outcome);
      if (outcome.status === "refs") {
        const missing = await missingRefFetchObjects(context, outcome);
        if (missing.length) throw new RefFetchIncompleteError(missing, notices);
      }
      fetched = { outcome, failed: repaired.failed };
    }
    retainBasis = fetched.outcome.status === "unreachable" && fetched.outcome.completedFailure === true;
    return { ...fetched.outcome, notices };
  } catch (error) {
    retainBasis = error instanceof EffectiveTransportError
      || error instanceof RefFetchRefusalError && !(error instanceof RefFetchIncompleteError);
    throw error;
  } finally { if (!retainBasis) await finishRefFetchBasis(refSyncCleanupContext(context), remote.name, basis); }
}

async function needsCompleteFetch(context: RefBackendContext, remote: string, notices: readonly PullNotice[]): Promise<boolean> {
  try { return await resolveTransport(remote, "fetch", () => refFetchNeedsCompleteness(context)); }
  catch (error) {
    if (!(error instanceof EffectiveTransportError)) throw error;
    throw new RefFetchRefusalError(refTransportTargetFailure(error.message), notices);
  }
}

async function runRefFetch(context: RefBackendContext, args: string[], input: string, signal?: AbortSignal): Promise<{ outcome: FetchOutcome; failed: boolean }> {
  try {
    return { outcome: parseFetchPorcelain(await context.exec("git", args, { cwd: context.checkoutRoot, signal, input,
      diagnosticLocale: "stable", interaction: PASSIVE_REMOTE_INTERACTION, preserveOutput: true })), failed: false };
  } catch (error) {
    const failure = normalizeGitRejection(error, { command: "git", args });
    if (failure.kind === "unexpected") throw error;
    if (failure.kind === "spawn-failure") throw failure;
    const parsed = parseFetchPorcelain(failure);
    const outcome: FetchOutcome = parsed.status === "unreachable" && failure.kind === "canceled" && signal?.aborted
      ? { ...parsed, cause: "timeout" } : parsed;
    return { outcome, failed: true };
  }
}
