/** production authority, reader, and provisioning composition for ordinary Errand open */
import { randomUUID } from "node:crypto";
import { readRuntimeErrand, transitionRuntimeErrand, type ErrandRuntimeStorageOptions } from "../store/errand-runtime-transactions.js";

import type { GitExecInput } from "../git/exec.js";
import { syncLocalBase } from "../git/base-sync.js";
import { createProjectionRemovalSlots } from "../store/projection/removal-slots.js";
import { passingProjectionRemovalSlots } from "../git/worktree-removal.js";
import { provisionTransientLocus } from "../locus/provisioning.js";
import { createNodeProvisioningDependencies } from "../locus/provisioning-runtime.js";
import { runDerivedLocusStateProbe } from "../../handlers/derived-locus-state-probe.js";
import type { GitExec } from "../git/exec.js";
import { normalizeGitRejection } from "../git/process-error.js";
import { plannedErrandOwnerUid, transformStoreErrand } from "./store-runtime.js";
import { rollbackIdentityClaim } from "./identity-claims.js";
import {
  provePauseHead,
  rollbackOrdinaryErrandResumeTransform,
  type OrdinaryErrandRecord,
} from "./identity-transitions.js";
import { serializeTransientIdentityRecord, type TransientIdentityRecord } from "./identity-record.js";
import { transactTransientIdentities } from "./identity-transaction.js";
import {
  openOrdinaryErrandWithDisposition,
  type OpenOrdinaryErrandExecution,
  type ResumeAuthorizationResult,
} from "./open.js";
import {
  createGhChangeRequestLifecyclePort,
  evaluateChangeRequestReentry,
  resolveChangeRequestLifecycleConfiguration,
  type PromotionReentryEvidence,
} from "./change-request-lifecycle.js";
import type { ErrandInboxOrigin } from "./inbox-origin.js";
import type { ErrandOperationResult } from "./operation-result.js";
import type { ErrandBranchType } from "./branch-type.js";

export interface OpenOrdinaryErrandRuntimeOptions extends ErrandRuntimeStorageOptions {
  readonly cwd: string;
  readonly ownerUid?: string;
  readonly slug: string;
  readonly type?: ErrandBranchType;
  readonly intent?: string;
  readonly inbox: ErrandInboxOrigin | null;
  readonly protection: "full" | "partial";
  readonly base: string;
  /** whether a new Errand branch must first synchronize the configured local base */
  readonly syncBase: boolean;
  readonly createdAt: string;
  readonly identity: string;
  readonly locationTemplate: string;
  readonly repo: string;
  readonly isolation?: "prefer-primary" | "require-isolation";
  readonly changeRequestReentry?: "advisory" | "strict";
  readonly promotionReentry?: PromotionReentryEvidence;
  readonly pausedHeadReentry?: "ancestry" | "exact";
  readonly expectedResumeGeneration?: {
    readonly claimId: string;
    readonly expectedHead: string;
  };
  /** owner UID of the live Errand the open's description plan expects to resume. the plan wrote no description for a
   * new generation, so reaching a fresh claim instead refuses, as does reading or resuming another live generation. */
  readonly plannedResume?: string;
  readonly postCreateScript: string;
  readonly registeredHarnessDirs: string;
  readonly exec: GitExec;
  readonly execInput: GitExecInput;
}

/**
 * run the complete production ordinary-Errand open composition
 * @param options - runtime identity, topology, and provisioning inputs
 * @returns the public mutation result
 */
export async function openOrdinaryErrandAtRuntime(
  options: OpenOrdinaryErrandRuntimeOptions,
): Promise<ErrandOperationResult> {
  return (await openOrdinaryErrandAtRuntimeWithDisposition(options)).result;
}

/**
 * run production ordinary-Errand open with internal rollback evidence for composing callers
 * @param options - runtime identity, topology, and provisioning inputs
 * @returns the mutation result and whether failed provisioning retained recovery state
 */
export async function openOrdinaryErrandAtRuntimeWithDisposition(
  options: OpenOrdinaryErrandRuntimeOptions,
): Promise<OpenOrdinaryErrandExecution> {
  let spawnLock: OpenOrdinaryErrandExecution["spawnLock"];
  const ownerUid = planOpenOwnerUid(options);
  const planned = options.plannedResume === undefined ? {} : { plannedGeneration: options.plannedResume };
  const execution = await openOrdinaryErrandWithDisposition({
    slug: options.slug,
    ownerUid,
    type: options.type,
    intent: options.intent,
    inbox: options.inbox,
    protection: options.protection,
    base: options.base,
    createdAt: options.createdAt,
    identityName: options.identity,
    locationTemplate: options.locationTemplate,
    repo: options.repo,
    isolation: options.isolation,
    dependencies: {
      readFrame: () => runDerivedLocusStateProbe({
        cwd: options.cwd,
        store: options.store,
        projectId: options.projectId,
        identity: options.identity,
        baseBranch: options.base,
        exec: options.exec,
      }),
      readIdentity: async () => {
        const read = await readRuntimeErrand({ ...options, ...planned, opening: true }, options, options.slug);
        if (read.kind === "applied" || read.kind === "idempotent") {
          if (options.expectedResumeGeneration !== undefined
            && !matchesExpectedResumeGeneration(read.value, options.expectedResumeGeneration)) {
            return { kind: "refused" as const, reason: "Errand generation changed before materialization." };
          }
          return { kind: "ready" as const, record: read.value };
        }
        return read.kind === "refused"
          ? { kind: "refused" as const, reason: read.reason }
          : { kind: "error" as const, message: read.message };
      },
      authorizeResume: (record) => authorizeOpenResume(options, record),
      recoverOpen: (record) => recoverOpenIdentityBranch(options.exec, options.base, record),
      claim: async (record) => {
        if (options.plannedResume !== undefined) return { kind: "refused", reason: `Errand ${record.slug} was planned to resume its `
          + `open generation (UID ${options.plannedResume}), which is no longer open, so no description was planned for a new `
          + "Errand. No writes were applied; run arc errand open again." };
        const claimed = await transitionRuntimeErrand(options, options, { kind: "create", record, ownerUid }, `arc: open errand ${record.slug}`);
        if (claimed.kind === "applied" || claimed.kind === "idempotent") {
          if (claimed.value === null) return { kind: "error", message: "Identity claim returned no record" };
          return { kind: claimed.kind, record: claimed.value };
        }
        return claimed.kind === "refused"
          ? { kind: "refused", reason: claimed.reason }
          : { kind: "error", message: claimed.message };
      },
      resume: async (record, authorization, updatedAt) => {
        const resumed = await transitionRuntimeErrand({ ...options, ...planned }, options, { kind: "resume", previous: record, authorization, updatedAt },
          `arc: resume errand ${record.slug}`);
        if (resumed.kind === "applied" || resumed.kind === "idempotent") {
          if (resumed.value === null) return { kind: "error" as const, message: "Resume returned no identity" };
          return { kind: resumed.kind, record: resumed.value };
        }
        return resumed.kind === "refused"
          ? { kind: "refused" as const, reason: resumed.reason }
          : { kind: "error" as const, message: resumed.message };
      },
      rollbackClaim: async (record) => {
        if (options.store?.capabilities.stateOffBranch) {
          const companions = await options.rollbackCompanionWrites?.() ?? [];
          const rolledBack = await transformStoreErrand({ ...options, store: options.store, companionWrites: companions, planCompanions: undefined }, record, (basis) => {
            const actual = basis.get(record.slug);
            if (actual === undefined) return { kind: "idempotent", value: null };
            if (serializeTransientIdentityRecord(actual) !== serializeTransientIdentityRecord(record)) return { kind: "refused", reason: "Errand generation changed before rollback." };
            return { kind: "applied", records: new Map(), value: null };
          }, true);
          return rolledBack.kind === "applied" || rolledBack.kind === "idempotent" ? { kind: "rolled-back" } : { kind: "generation-mismatch" };
        }
        const rolledBack = await rollbackIdentityClaim({
          exec: options.exec,
          execInput: options.execInput,
          identity: options.identity,
        }, {
          remote: "origin",
          message: `arc: roll back errand ${record.slug}`,
          expected: record,
        });
        return rolledBack.kind === "retired"
          ? { kind: "rolled-back" }
          : { kind: "generation-mismatch" };
      },
      rollbackResume: async (previous, resumed) => {
        const rollback = options.store?.capabilities.stateOffBranch
          ? await transformStoreErrand({ ...options, store: options.store, companionWrites: [], planCompanions: undefined }, previous, rollbackOrdinaryErrandResumeTransform(previous, resumed))
          : await transactTransientIdentities({
          exec: options.exec,
          execInput: options.execInput,
          identity: options.identity,
        }, {
          remote: "origin",
          message: `arc: roll back errand resume ${previous.slug}`,
          transform: rollbackOrdinaryErrandResumeTransform(previous, resumed),
        });
        return rollback.kind === "applied" || rollback.kind === "idempotent"
          ? { kind: "rolled-back" as const }
          : { kind: "generation-mismatch" as const };
      },
      provision: async (request) => {
        const provisioned = await provisionTransientLocus({
          ...request,
          dependencies: createNodeProvisioningDependencies({
            exec: options.exec,
            projectionRemovalSlots: options.store === undefined ? passingProjectionRemovalSlots
              : createProjectionRemovalSlots({ store: options.store, identity: options.identity }),
            base: options.base,
            branch: request.branch,
            ...(options.syncBase ? {
              synchronizeBase: () => syncLocalBase({ exec: options.exec, baseBranch: options.base }),
            } : {}),
            postCreateScript: options.postCreateScript,
            registeredHarnessDirs: options.registeredHarnessDirs,
          }),
        });
        if (provisioned.kind === "provisioned" && provisioned.receipt.lock !== undefined) {
          spawnLock = { checkoutPath: provisioned.receipt.checkoutPath, lock: provisioned.receipt.lock };
        }
        return provisioned;
      },
    },
  });
  return spawnLock === undefined ? execution : { ...execution, spawnLock };
}

function authorizeOpenResume(options: OpenOrdinaryErrandRuntimeOptions, record: OrdinaryErrandRecord): Promise<ResumeAuthorizationResult> {
  const evidence = options.promotionReentry;
  if (evidence === undefined) {
    return authorizeOrdinaryErrandResume(options.exec, options.base, record, options.changeRequestReentry, options.pausedHeadReentry);
  }
  if (record.state !== "awaiting-merge") return Promise.resolve({ kind: "refused", reason: "The awaiting Errand changed; retry promotion." });
  const verdict = evaluateChangeRequestReentry(evidence, record.changeRequest);
  return Promise.resolve(verdict.kind === "refused" ? verdict
    : { kind: "authorized", authorization: evidence, expectedBranchHead: evidence.cut });
}

function planOpenOwnerUid(options: OpenOrdinaryErrandRuntimeOptions): string | undefined {
  if (options.protection !== "full" || !options.store?.capabilities.stateOffBranch) return undefined;
  return options.ownerUid ?? plannedErrandOwnerUid(options.slug.trim(), options.companionWrites) ?? randomUUID();
}

function matchesExpectedResumeGeneration(
  record: TransientIdentityRecord | null,
  expected: { readonly claimId: string; readonly expectedHead: string },
): boolean {
  if (record === null || record.kind !== "errand" || record.purpose !== "errand"
    || record.claimId !== expected.claimId) return false;
  if (record.state === "paused") return record.savedHead === expected.expectedHead;
  return record.state === "awaiting-merge" && record.changeRequest.headSha === expected.expectedHead;
}

async function recoverOpenIdentityBranch(
  exec: GitExec,
  base: string,
  record: OrdinaryErrandRecord,
): Promise<
  | { kind: "ready"; expectedBranchHead: string | null }
  | { kind: "refused"; reason: string }
  | { kind: "error"; message: string }
> {
  const ref = `refs/heads/${record.branch}`;
  const existsArgs = ["show-ref", "--verify", "--quiet", ref];
  try {
    await exec("git", existsArgs);
  } catch (error) {
    const normalized = normalizeGitRejection(error, { command: "git", args: existsArgs });
    return normalized.exitCode === 1
      ? { kind: "ready", expectedBranchHead: null }
      : { kind: "error", message: normalized.message };
  }
  let head: string;
  try {
    head = (await exec("git", ["rev-parse", "--verify", `${ref}^{commit}`])).stdout.trim();
  } catch (error) {
    return { kind: "error", message: error instanceof Error ? error.message : String(error) };
  }
  const baseArgs = ["merge-base", "--is-ancestor", head, base];
  try {
    await exec("git", baseArgs);
    return { kind: "ready", expectedBranchHead: head };
  } catch (error) {
    const failure = normalizeGitRejection(error, { command: "git", args: baseArgs });
    if (failure.exitCode !== 1) return { kind: "error", message: failure.message };
  }
  const proof = await provePauseHead(exec, { remote: "origin", branch: record.branch, savedHead: head });
  if (proof.kind === "proven") return { kind: "ready", expectedBranchHead: head };
  return proof.kind === "refused"
    ? { kind: "refused", reason: proof.reason }
    : { kind: "error", message: proof.message };
}

/** prove the state-specific preservation or host predicate for ordinary Errand resume */
export async function authorizeOrdinaryErrandResume(
  exec: GitExec,
  base: string,
  record: OrdinaryErrandRecord,
  changeRequestReentry: "advisory" | "strict" = "advisory",
  pausedHeadReentry: "ancestry" | "exact" = "ancestry",
): Promise<ResumeAuthorizationResult> {
  if (record.state === "paused") {
    const proof = await provePauseHead(exec, {
      remote: "origin",
      branch: record.branch,
      savedHead: record.savedHead,
    });
    if (proof.kind === "proven") {
      if (pausedHeadReentry === "exact" && proof.evidence.remoteBranchTip !== record.savedHead) {
        return { kind: "refused", reason: "Paused materialization requires the exact remote head." };
      }
      return { kind: "authorized", authorization: proof.evidence };
    }
    return proof.kind === "refused"
      ? { kind: "refused", reason: proof.reason }
      : { kind: "error", message: proof.message };
  }
  if (record.state === "awaiting-merge") {
    const configured = await resolveChangeRequestLifecycleConfiguration(exec, base);
    if (configured === null) {
      return { kind: "refused", reason: "Configured origin coordinates are unavailable." };
    }
    const lifecycle = await createGhChangeRequestLifecyclePort(exec).read(configured, record.changeRequest);
    const reentry = evaluateChangeRequestReentry(lifecycle, record.changeRequest);
    if (changeRequestReentry === "strict" && reentry.kind === "authorized"
      && lifecycle.kind !== "open" && lifecycle.kind !== "requested-work") {
      return { kind: "refused", reason: `Host truth is ${lifecycle.kind}, not an exact open change request.` };
    }
    return reentry.kind === "authorized"
      ? { kind: "authorized", authorization: lifecycle, ...(reentry.advisory === undefined ? {} : { advisory: reentry.advisory }) }
      : reentry;
  }
  return { kind: "refused", reason: "Open identity already has no resume transition." };
}
