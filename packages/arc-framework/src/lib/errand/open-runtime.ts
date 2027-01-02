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
import { planGrantCarry } from "../autonomy/carry.js";
import type { RunEndNews } from "../autonomy/run-end.js";
import type { StartApproval, UnusedApproval } from "../autonomy/start-grant.js";
import type { ErrandEntryPlan } from "../inbox/errand-start-entry.js";
import { normalizeGitRejection } from "../git/process-error.js";
import { plannedErrandOwnerUid, transformStoreErrand, type ErrandStoreOptions } from "./store-runtime.js";
import { classifyFailedUndo, rollbackOpenClaim, type CapturedOpenEntry, type OpenReturnPlanner } from "./open-rollback.js";
import {
  provePauseHead,
  rollbackOrdinaryErrandResumeTransform,
  type OrdinaryErrandRecord,
  type OrdinaryErrandTransition,
} from "./identity-transitions.js";
import type { TransientIdentityRecord } from "./identity-record.js";
import { transactTransientIdentities } from "./identity-transaction.js";
import {
  openOrdinaryErrandWithDisposition,
  type OpenOrdinaryErrandDependencies,
  type OpenOrdinaryErrandExecution,
  type ResumeAuthorizationResult,
  type ResumeResult,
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
  readonly planRollbackCompanions?: OpenReturnPlanner;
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
  /** whether that Errand is one that an earlier run of this same start made */
  readonly repeated?: boolean;
  readonly refuseRecorded?: OpenOrdinaryErrandDependencies["refuseRecorded"];
  /** what a resume says of the Errand's grant, for a caller that relays no other words of its result */
  readonly onGrantNote?: (note: string) => void;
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
  let capturedEntry: CapturedOpenEntry | undefined, approval: StartApproval | undefined, unused: UnusedApproval | undefined, runEnd: RunEndNews | undefined;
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
    repeated: options.repeated,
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
      refuseRecorded: options.refuseRecorded,
      authorizeResume: (record) => authorizeOpenResume(options, record),
      recoverOpen: (record) => recoverOpenIdentityBranch(options.exec, options.base, record),
      capturedEntry: () => capturedEntry,
      claim: async (record) => {
        if (options.plannedResume !== undefined) return { kind: "refused", reason: `Errand ${record.slug} was planned to resume its `
          + `open generation (UID ${options.plannedResume}), which is no longer open, so no description was planned for a new `
          + "Errand. No writes were applied; run arc errand open again." };
        // the last attempt's is the one that was written
        let written: ErrandEntryPlan | undefined;
        const planCompanions = trackPlan(options.planCompanions, plan => { written = plan; });
        const claimed = await transitionRuntimeErrand({ ...options, planCompanions }, options, { kind: "create", record, ownerUid }, `arc: open errand ${record.slug}`);
        if (claimed.kind === "applied" || claimed.kind === "idempotent") {
          if (claimed.value === null) return { kind: "error", message: "Identity claim returned no record" };
          approval = written?.approval;
          if (claimed.kind === "applied" && planCompanions !== undefined && options.inbox?.version !== undefined) {
            capturedEntry = { entry: options.inbox.title, leftQueue: written?.writes.some(write => write.reference.kind === "personal/errand-queue") ?? false };
          }
          return { kind: claimed.kind, record: claimed.value };
        }
        if (claimed.kind === "error") return { kind: "error", message: claimed.message };
        unused = claimed.entryRefusal?.unused;
        return claimed;
      },
      resume: (record, authorization, updatedAt) => resumeWithGrant({ ...options, ...planned }, { kind: "resume", previous: record, authorization, updatedAt }),
      rollbackClaim: async (record) => {
        const undone = await rollbackOpenClaim(options, record);
        if (undone.kind === "rolled-back") runEnd = undone.news;
        return undone;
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
        return rollback.kind === "applied" || rollback.kind === "idempotent" ? { kind: "rolled-back" } : classifyFailedUndo(rollback);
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
  return { ...execution, ...(spawnLock === undefined ? {} : { spawnLock }), ...(approval === undefined ? {} : { approval }), ...(unused === undefined ? {} : { unused }), ...(runEnd === undefined ? {} : { runEnd }) };
}

/** resume an Errand that was left, and take its grant to this clone in the same batch where one stands */
async function resumeWithGrant(options: OpenOrdinaryErrandRuntimeOptions & Pick<ErrandRuntimeStorageOptions, "plannedGeneration">,
  request: Extract<OrdinaryErrandTransition, { kind: "resume" }>): Promise<ResumeResult> {
  const { store } = options, { slug, claimId } = request.previous;
  // the last attempt's is the one that was written
  const notes: (string | null)[] = [];
  const planResume: ErrandStoreOptions["planResume"] = store === undefined ? undefined : async ({ reference: { owner } }) => {
    const { plan, note } = await planGrantCarry({ store, owner, claimId, checkoutRoot: options.cwd, identity: options.identity, verb: resumingCommand(options),
      now: () => new Date(request.updatedAt), random: Math.random });
    notes.push(note);
    return plan;
  };
  const resumed = await transitionRuntimeErrand({ ...options, planResume }, options, request, `arc: resume errand ${slug}`);
  if (resumed.kind === "refused") return { kind: "refused", reason: resumed.reason };
  if (resumed.kind === "error") return { kind: "error", message: resumed.message };
  const advisory = notes.at(-1) ?? undefined;
  if (advisory !== undefined) options.onGrantNote?.(advisory);
  return resumed.value === null ? { kind: "error", message: "Resume returned no identity" } : { kind: resumed.kind, record: resumed.value, advisory };
}

/** the command that resumes, by what only it asks of a resume */
function resumingCommand({ promotionReentry, expectedResumeGeneration }: OpenOrdinaryErrandRuntimeOptions): string {
  if (promotionReentry !== undefined) return "arc errand promote";
  return expectedResumeGeneration === undefined ? "arc errand open" : "arc errand materialize";
}

function trackPlan(plan: ErrandStoreOptions["planCompanions"], onPlanned: (planned: ErrandEntryPlan) => void): ErrandStoreOptions["planCompanions"] {
  if (plan === undefined) return undefined;
  return async (primary, claim) => {
    const planned = await plan(primary, claim);
    if (planned.status === "ok") onPlanned(planned.result);
    return planned;
  };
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
