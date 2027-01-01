/** an approved design unit's merge, at a host that keeps its own state between attempts */
import { IntegrationCheckpointCompositionRecordSchema } from "../../src/scripts/integration/checkpoint-store.js";
import {
  IntegrationBindingChangedError, mergeIntegration,
  type IntegrationFinalPlan, type IntegrationMergeDependencies, type IntegrationMergeResult, type IntegrationMergeTarget,
} from "../../src/scripts/integration/merge.js";
import { composeCanonicalSettlementPlan } from "../../src/scripts/integration/settlement-plan.js";
import type { RequiredChecksObservationResult } from "../../src/scripts/review-gate/checks-await.js";
import type { HostHoldPorts } from "../../src/scripts/review-gate/host-hold.js";
import type { HostMergeReading } from "../../src/scripts/review-gate/host-merge-verdict.js";
import { holdMergeLock, MergeLockTransitionRequestSchema, releaseMergeLock, type MergeLockPort } from "../../src/scripts/review-gate/merge-lock.js";
import { resolveMergeMethod, type MergeMethod, type MergeMethodPolicyPort } from "../../src/scripts/review-gate/merge-method.js";
import { checkReading, hostAnswering } from "./integration-checkpoint.js";

export type Reading = Extract<HostMergeReading, { state: "read" }>;

export const oid = (character: string): string => character.repeat(40);
export const digest = (character: string): `sha256:${string}` => `sha256:${character.repeat(64)}`;
export const BASE = oid("b"), HEAD = oid("c");
export const checkpointHandle = `checkpoint-v1:${HEAD}:${digest("e")}`;
export const request = { schemaVersion: 1, workUnit: "example", checkpointHandle } as const;
export const again = ["arc", "integrate", "merge", "example", "--checkpoint", checkpointHandle];
export const target: IntegrationMergeTarget = { repository: "owner/repo", pullRequest: 42, baseRef: "main", headRef: "feat/example", headSha: HEAD };

export const facts = { state: "read", draft: false, rebaseable: true, baseRef: "main" } as const;
export const allowed: Reading = { ...facts, verdict: "allowed" };
export const noNewApproval = { status: "observed", value: 0, changed: [] };

/** the pull request as the host holds it, and how often it was unlocked, read and asked to merge */
export interface Host {
  repository: string;
  pullRequest: number;
  open: boolean;
  locked: boolean;
  merged: boolean;
  head: string;
  baseRef: string;
  lifts: number;
  verdicts: number;
  merges: number;
}

export interface Arranged {
  lock?: "draft" | "none";
  verdict?: (host: Host) => Reading;
  ports?: Partial<HostHoldPorts>;
  checks?: (host: Host) => RequiredChecksObservationResult;
  method?: MergeMethod;
  headContainsBase?: boolean | null;
  stackPosition?: "non-delivery" | "top";
  refusal?: string;
  /** what else changes as the lock comes off */
  onLift?: (host: Host) => void;
  overrides?: Partial<IntegrationMergeDependencies>;
}

/** a plan that goes ahead. an Errand's plan also names the branch it fetched. */
export function planned(current: IntegrationMergeTarget): Extract<IntegrationFinalPlan, { status: "available" }> & { baseBranch: string } {
  return { status: "available", target: current, baseOid: BASE, baseBranch: "main", plan: { state: "proceed" },
    observation: { movement: "disjoint", integrationEvidenceComplete: true, feasibility: { state: "clean", base: BASE, head: current.headSha },
      admission: { state: "mergeable", repository: current.repository, changeRequest: current.pullRequest, baseRef: current.baseRef,
        base: BASE, head: current.headSha } } };
}

/** an approved design unit at a host that lifts and holds its draft lock, and merges whatever it is asked to unless it refuses */
export function approvedUnit({ lock = "draft", verdict = () => allowed, ports = {}, checks = () => checkReading("green"), method = "merge",
  headContainsBase = false, stackPosition = "non-delivery", refusal, onLift = () => {}, overrides = {} }: Arranged = {}) {
  const host: Host = { repository: "owner/repo", pullRequest: 42, open: true, locked: lock === "draft", merged: false, head: HEAD, baseRef: "main",
    lifts: 0, verdicts: 0, merges: 0 };
  const mergeMethod = { schemaVersion: 1, mode: "review-merge-method-resolve", repository: "owner/repo", stackPosition, state: "validated",
    nextAction: "use-method", method, allowedMethods: [method], policyFingerprint: digest("d") } as const;
  const readVerdict: HostHoldPorts["verdict"]["read"] = async asked => {
    host.verdicts += 1;
    const actual = { pullRequest: host.pullRequest, headSha: host.head, baseRef: host.baseRef };
    if (asked.pullRequest !== host.pullRequest) return { state: "target-mismatch", difference: "change-request", actual };
    if (asked.headSha !== host.head) return { state: "target-mismatch", difference: "head", actual };
    if (asked.baseRef !== undefined && asked.baseRef !== host.baseRef) return { state: "target-mismatch", difference: "base-ref", actual };
    const reading = verdict(host);
    return reading.verdict === "pending" ? reading : { ...reading, draft: reading.draft || host.locked };
  };
  const dependencies: IntegrationMergeDependencies = {
    readCheckpoint: async () => IntegrationCheckpointCompositionRecordSchema.parse({ schemaVersion: 1,
      semanticsVersion: "integration-checkpoint-composition/v1", checkpointId: "6ba7b810-9dad-11d1-80b4-00c04fd430c8",
      workUnit: "example", approvedHead: HEAD, target, lifecycleVersion: "meta-example:v1",
      settlementPlan: composeCanonicalSettlementPlan([]), mergeMethod: { ...mergeMethod, allowedMethods: [method] }, compositionDigest: digest("e") }),
    executeSettlement: async () => ({ state: "settled", completedActions: 0 }),
    readStatus: async () => ({ actualHead: HEAD, lifecycleComplete: true, lifecycleVersion: "meta-example:v1", target }),
    readMerged: async () => host.merged ? { merged: true, providerMergeId: oid("d") } : { merged: false, providerMergeId: null },
    readConfiguredBase: async () => "main",
    refreshTarget: async asked => {
      if (asked.repository !== host.repository) {
        throw new IntegrationBindingChangedError("target", "The live repository no longer matches the checkpointed target.");
      }
      if (!host.open) throw new IntegrationBindingChangedError("target", "The checkpointed change request is no longer open.");
      if (asked.baseRef !== host.baseRef) {
        throw new IntegrationBindingChangedError("target", "The live target no longer identifies the checkpointed change request.");
      }
      return { ...asked, headSha: host.head };
    },
    releaseLock: async () => {
      if (!host.locked) return { state: "no-lock" };
      Object.assign(host, { locked: false, lifts: host.lifts + 1 });
      onLift(host);
      return { state: "released" };
    },
    holdLock: async asked => {
      if (lock === "none") return { state: "no-lock" };
      if ((asked?.headSha ?? host.head) !== host.head) return { state: "blocked" };
      host.locked = true;
      return { state: "held" };
    },
    createLockRequest: async asked => MergeLockTransitionRequestSchema.parse({ schemaVersion: 1, treeRoot: "/candidate",
      target: { repository: asked?.repository ?? "owner/repo", pullRequest: asked?.pullRequest ?? 42, headSha: asked?.headSha ?? HEAD },
      vehicle: { kind: "work-unit", slug: "example", archiveCadence: "manual" } }),
    observeChecks: async () => checks(host),
    resolveMergeMethod: async () => ({ ...mergeMethod, allowedMethods: [method] }),
    hostMerge: {
      openPorts: () => hostAnswering(allowed, { ...ports, verdict: { read: readVerdict } }),
      readMergeLock: async () => lock,
      readHeadContainsBase: async () => headContainsBase,
    },
    readFinalPlan: async (current, refused) => refused === undefined ? planned(current)
      : { ...planned(current), plan: { state: "blocked", reason: "host-refused", detail: refused.detail } },
    mergePinned: async asked => {
      host.merges += 1;
      if (refusal !== undefined) return { state: "refused", target: asked, detail: refusal };
      host.merged = true;
      return { state: "merged", target: asked, providerMergeId: oid("d") };
    },
    ...overrides,
  };
  return { host, dependencies, merge: () => mergeIntegration(request, dependencies) };
}

/** the command a stop prints, and the text around it */
export function printed(result: IntegrationMergeResult): { argv: readonly string[]; text: string } {
  if (result.state === "awaiting-checks") return result.payload.retry;
  if (result.state !== "blocked") throw new Error(`Expected a stop, not ${JSON.stringify(result)}`);
  return result.remedy;
}

/** resolve the merge method as the command does, over settings and rules a case can change */
export function underPolicy({ dependencies }: { dependencies: IntegrationMergeDependencies },
  readPolicy: MergeMethodPolicyPort["readPolicy"], configured: () => MergeMethod = () => "merge"): void {
  dependencies.resolveMergeMethod = (repository, stackPosition, baseRef) => resolveMergeMethod(configured(),
    { resolveRepository: async () => repository, readPolicy }, repository, stackPosition, baseRef);
}

/** lift and hold the lock as the command does, over the pull request as the host holds it at each step */
export function realLock({ host, dependencies }: { host: Host; dependencies: IntegrationMergeDependencies },
  faults: { release?: Partial<MergeLockPort>; hold?: Partial<MergeLockPort> } = {}) {
  const port: MergeLockPort = {
    readMergeLock: async () => ({ state: "value", value: "draft" }),
    resolveRepository: async () => ({ repository: host.repository, defaultBranch: "main" }),
    resolvePullRequest: async (repository, number) => ({ repository, number, state: host.open ? "open" : "closed",
      headBranch: target.headRef, headRepository: repository, headSha: host.head, locked: host.locked }),
    checkReadiness: async asked => ({ schemaVersion: 1, mode: "review-readiness", diagnostics: [], state: "ready", nextAction: "none",
      payload: { target: asked.target, vehicle: asked.vehicle } }),
    applyTransition: async ({ transition }) => {
      host.locked = transition === "hold";
      if (transition === "release") host.lifts += 1;
    },
  };
  dependencies.releaseLock = async asked => releaseMergeLock(await dependencies.createLockRequest(asked), { ...port, ...faults.release });
  dependencies.holdLock = async asked => holdMergeLock(await dependencies.createLockRequest(asked), { ...port, ...faults.hold });
  return port;
}

/** a readiness answer that finds one thing wrong with the unit */
export const notReady = (code: string, message: string): Partial<MergeLockPort> => ({ checkReadiness: async asked => {
  const fact = { code, path: "work-item/meta:example", message };
  return { schemaVersion: 1, mode: "review-readiness", state: "invalid", nextAction: "stop", diagnostics: [fact],
    payload: { target: asked.target, vehicle: asked.vehicle, facts: [fact] } };
} });

/** a read or a call that always fails */
export const failing = (message: string) => async (): Promise<never> => { throw new Error(message); };
