/** Production boundaries for the exact-checkpoint integration merge. */

import { nativeCheckpointOwner, writeWorkUnitLandingCommit } from "./landing-link.js";
import { readSingletonLandingClosure } from "../review-gate/runtime/review-closure.js";
import { readStoredLifecycleSummary } from "./lifecycle-record.js";
import { z } from "zod";

import { resolveNamedReviewWorkUnitInvocation } from "../review-gate/runtime/review-work-unit.js";
import { requireCurrentReviewPublication } from "../review-gate/runtime/singleton-publication.js";
import { resolveReviewInvocation, type ReviewInvocationInput } from "../review-gate/runtime/invocation.js";
import { createStoreLifecycleStorage } from "../../lib/store/lifecycle-storage.js";
import { currentNamedWorkItem } from "../../lib/store/kinds/review/access-shared.js";
import { FrontlineReviewWorkError, namesRetiredReviewWork } from "../../lib/store/kinds/review/stored-frontline.js";
import { readConfigSettings } from "../../lib/config/status-reader.js";
import {
  createCurrentBaseDriftAdapters,
  workUnitPathTreatmentContext,
} from "../../lib/base-drift/current-adapters.js";
import { runBaseDrift, type BaseDriftResult } from "../../lib/git/base-distance.js";
import {
  getCurrentBranch,
  observeGitMergeFeasibility,
  resolveIdentity,
  type GitExec,
  type GitMergeFeasibility,
} from "../../lib/git/index.js";
import { createRawGitExec } from "../../lib/io-context.js";
import { SlugSchema } from "../../lib/kernel/schema/slug.js";
import {
  ChangeRequestMergeObservationSchema,
  observeChangeRequestMergeAdmission,
  resolveChangeRequest,
  type ChangeRequestMergeObservation,
  type ChangeRequestResolutionPort,
} from "../review-gate/change-request.js";
import { observeGhVehicleChecks } from "../review-gate/hosts/github/published-check-observation.js";
import { evaluateReviewReadiness } from "../review-gate/readiness.js";
import { createGhChangeRequestResolutionPort } from "../review-gate/hosts/github/change-request.js";
import { createGhChangeRequestMergeObservationPort } from
  "../review-gate/hosts/github/merge-observation.js";
import { resolveAcceptableDeliveryBaseRefs } from
  "../review-gate/core/delivery-member-lookup.js";
import { readGhRequiredStatusPolicy } from "../review-gate/hosts/github/checks-await.js";
import { GhMergeLockPort } from "../review-gate/hosts/github/merge-lock.js";
import { createGhMergeMethodPolicyPort } from "../review-gate/hosts/github/merge-method.js";
import { createGhHostHoldPorts } from "../review-gate/hosts/github/host-hold-ports.js";
import { createGitTreeReadFs } from "../review-gate/hosts/local/git-tree-fs.js";
import { readAncestry } from "../../lib/work-unit/git-decomposition-object-readers.js";
import { RepositoryDeliveryMemberLookup } from "../review-gate/hosts/local/delivery-member-lookup.js";
import { readMergeLockSetting } from "../review-gate/hosts/local/merge-lock-config.js";
import {
  GhHostedReviewPort,
  HostedProcessError,
  hostedGhRunner,
  type HostedProcessRunner,
} from "../review-gate/hosted/gh-process.js";
import { settleHostedFinding } from "../review-gate/hosted/settle.js";
import { holdMergeLock, releaseMergeLock } from "../review-gate/merge-lock.js";
import { MergeMethodSchema, resolveMergeMethod } from "../review-gate/merge-method.js";
import { createRespondDependencies } from "../review-gate/runtime/respond-composition.js";
import { respondToReviewCommand } from "../review-gate/runtime/respond-command.js";
import { integrationCheckpointLocation, readIntegrationCheckpointComposition } from "./checkpoint-store.js";
import {
  checkpointMovementCause,
  composeCheckpointMovementPlan,
  CheckpointMovementObservationSchema,
} from "./checkpoint.js";
import {
  IntegrationBindingChangedError,
  type IntegrationFinalPlan,
  type IntegrationMergeDependencies,
  type IntegrationMergeTarget,
} from "./merge.js";
import { executeSettlementPlan } from "./settlement-execution.js";
import { closeoutCompletedDelivery } from "../../lib/delivery/closeout.js";
import { composeDeliveryCloseoutDependencies } from "../delivery/closeout-composition.js";
import { RepositoryGitCommonStatePublisher } from "../../lib/git-common-state.js";
import { readWorkUnit } from "../../lib/store/lifecycle-write.js";
import { sameOwner } from "../../lib/store/identity.js";
import { StoreRefusalError } from "../../lib/store/refusal-error.js";
import { WorkUnitReadPlacementSchema } from "../../lib/store/placement.js";
import type { SettlementAction } from "./settlement-plan.js";
import {
  readLifecycleSummary,
  type IntegrationLifecycleStoragePort,
} from "./checkpoint-composition.js";

const GitHubMergeResponseSchema = z.object({
  merged: z.boolean(),
  message: z.string(),
  sha: z.string().nullable().optional(),
}).loose();
const GitHubMergeConfirmationSchema = z.object({
  number: z.number().int().positive(),
  merged: z.boolean(),
  merge_commit_sha: z.string().nullable(),
  base: z.object({ ref: z.string().min(1) }).loose(),
  head: z.object({ ref: z.string().min(1), sha: z.string().min(1) }).loose(),
}).loose();

/** Whether a saved settlement step carries review work this version cannot settle, so its whole plan is refused. */
export function carriesRetiredReviewWork(action: SettlementAction): boolean {
  return action.channel === "candidate-response-confirmation"
    || (action.channel === "review-response" && (action.request.source.kind === "frontline"
      || namesRetiredReviewWork(action.request.policyRequest)));
}

/**
 * Explain why a final merge plan has no exact base movement, naming the drift read's own cause when it has one.
 *
 * @param drift - The final authoritative base drift.
 * @param observedHeadSha - The refreshed host head the drift must have analyzed.
 * @returns The refusal detail.
 */
export function finalBaseMovementUnavailableDetail(drift: BaseDriftResult, observedHeadSha: string): string {
  if (typeof drift.headOid === "string" && drift.headOid !== observedHeadSha) {
    return `The authoritative drift head ${drift.headOid} does not match the refreshed host head ${observedHeadSha}.`;
  }
  return drift.verdict === "unavailable"
    ? `The final authoritative base movement could not be established: ${drift.detail}`
    : "The final authoritative base movement could not be established.";
}

/** Bind final work-unit movement evidence to one refreshed host target. */
export function composeIntegrationFinalPlan(input: {
  readonly drift: Pick<
    BaseDriftResult,
    "verdict" | "baseOid" | "headOid" | "movement" | "integrationEvidence" | "overlap"
  >;
  readonly target: IntegrationMergeTarget;
  readonly feasibility: GitMergeFeasibility;
  readonly admission: ChangeRequestMergeObservation;
}): IntegrationFinalPlan {
  const { drift, target } = input;
  if (drift.baseOid === null || typeof drift.headOid !== "string" || drift.headOid !== target.headSha
    || drift.movement === undefined
    || (drift.verdict !== "clean" && drift.verdict !== "reconcile")) {
    return {
      status: "unavailable",
      target,
      baseOid: drift.baseOid,
      detail: typeof drift.headOid === "string" && drift.headOid !== target.headSha
        ? `The authoritative drift head ${drift.headOid} does not match the refreshed host head ${target.headSha}.`
        : "The final authoritative base movement could not be established.",
    };
  }
  const observation = CheckpointMovementObservationSchema.parse({
    movement: drift.movement,
    ...checkpointMovementCause(drift.overlap?.status),
    integrationEvidenceComplete: drift.integrationEvidence?.coverage === "complete",
    feasibility: input.feasibility,
    admission: input.admission,
  });
  return {
    status: "available",
    target,
    baseOid: drift.baseOid,
    observation,
    plan: composeCheckpointMovementPlan(observation),
  };
}

function failureDetail(error: unknown): string {
  const detail = (error instanceof Error ? error.message : String(error)).replace(/\s+/gu, " ").trim();
  return detail.slice(0, 1_024) || "The host operation failed without diagnostic detail.";
}

/** Bind Git, GitHub, review, lifecycle, and checkpoint stores to the merge reducer. */
export function createIntegrationMergeDependencies(options: ReviewInvocationInput & {
  workUnit: string;
  lifecycleStorage?: IntegrationLifecycleStoragePort;
  changeRequestPort?: ChangeRequestResolutionPort;
  hostedRunner?: HostedProcessRunner;
  /** Whether to confirm the landing commit on replay, defaulting to the native store's landing-link requirement. */
  confirmMergeIdentity?: boolean;
}): IntegrationMergeDependencies {
  const input = { ...options, ...resolveReviewInvocation(options) };
  let settingsPromise: ReturnType<typeof readConfigSettings> | null = null;
  const settings = () => {
    settingsPromise ??= readConfigSettings(input.cwd);
    return settingsPromise;
  };
  const runner = input.hostedRunner ?? hostedGhRunner;
  const hostedPort = new GhHostedReviewPort(runner);
  const rawExec = input.reads?.rawExec() ?? createRawGitExec(input.cwd);
  const changeRequestPort = input.changeRequestPort
    ?? createGhChangeRequestResolutionPort(input.exec, input.cwd);
  const mergeObservationPort = createGhChangeRequestMergeObservationPort(runner);
  // Settlement alone binds the review family, so a merge that settles no response needs no bound work item.
  let respondDependencies: ReturnType<typeof createRespondDependencies> | undefined;
  const respond = () => respondDependencies ??= createRespondDependencies(input);
  const deliveryMemberLookup = new RepositoryDeliveryMemberLookup(input);
  const rootExec: GitExec = (command, args, options) => input.exec(command, args, {
    ...options,
    cwd: input.cwd,
  });
  const lockPort = new GhMergeLockPort(
    runner,
    (request) => evaluateReviewReadiness(request, {
      store: input.store,
      projectId: input.projectId,
      workItem: input.workItem,
      deliveryMemberLookup,
      readDeliveryAncestry: (ancestor, descendant) => readAncestry(rootExec, ancestor, descendant),
      fs: createGitTreeReadFs({
        cwd: input.cwd,
        revision: request.target.headSha,
        exec: input.exec,
      }),
    }),
    readMergeLockSetting,
  );

  const archiveCadence = async () => (await settings()).settings["archive.cadence"] === "manual"
    ? "manual" as const
    : "with-integration" as const;
  const lifecycleStorage = input.lifecycleStorage ?? createStoreLifecycleStorage({
    store: input.store,
    checkoutRoot: input.cwd,
  });

  // each request's address as the host already reported it, so naming the archive asks the host nothing more
  const requestUrls = new Map<number, string>();
  const currentTarget = async (): Promise<IntegrationMergeTarget> => {
    const branch = await getCurrentBranch(input.exec);
    if (branch === null) throw new Error("The integration merge requires an attached branch.");
    const repository = await changeRequestPort.resolveRepository();
    const candidates = (await changeRequestPort.listByHead(repository, branch))
      .filter(({ state }) => state === "OPEN");
    if (candidates.length !== 1 || candidates[0] === undefined) {
      throw new Error("The current integration branch does not identify one open change request.");
    }
    const changeRequest = candidates[0];
    return {
      repository,
      pullRequest: changeRequest.number,
      baseRef: changeRequest.baseRefName,
      headRef: changeRequest.headRefName,
      headSha: changeRequest.headRefOid,
    };
  };

  const liveTarget = async (target: IntegrationMergeTarget): Promise<IntegrationMergeTarget> => {
    const repository = await changeRequestPort.resolveRepository();
    if (repository.toLowerCase() !== target.repository.toLowerCase()) {
      throw new IntegrationBindingChangedError(
        "target", "The live repository no longer matches the checkpointed target.",
      );
    }
    const candidates = await changeRequestPort.listByHead(repository, target.headRef);
    const candidate = candidates.find(({ number }) => number === target.pullRequest);
    if (candidate === undefined || candidate.state !== "OPEN") {
      throw new IntegrationBindingChangedError("target", "The checkpointed change request is no longer open.");
    }
    requestUrls.set(candidate.number, candidate.url);
    return {
      repository,
      pullRequest: candidate.number,
      baseRef: candidate.baseRefName,
      headRef: candidate.headRefName,
      headSha: candidate.headRefOid,
    };
  };
  const confirmPinned = async (target: IntegrationMergeTarget) => {
    try {
      const response = GitHubMergeConfirmationSchema.parse(JSON.parse((await runner.run([
        "api", `repos/${target.repository}/pulls/${target.pullRequest}`,
      ])).stdout) as unknown);
      if (response.number !== target.pullRequest
        || response.base.ref !== target.baseRef
        || response.head.ref !== target.headRef) {
        return {
          state: "unavailable" as const,
          detail: "The confirmation no longer identifies the exact approved change request and target.",
        };
      }
      if (response.head.sha !== target.headSha) {
        return {
          state: "head-moved" as const,
          actualHead: response.head.sha,
          detail: "The change-request head moved before exact merge confirmation.",
        };
      }
      if (!response.merged) return { state: "unmerged" as const };
      return {
        state: "merged" as const,
        providerMergeId: response.merge_commit_sha,
      };
    } catch (error) {
      return {
        state: "unavailable" as const,
        detail: `Exact merged-state confirmation was unavailable: ${failureDetail(error)}`,
      };
    }
  };

  const lockRequest = async (target: IntegrationMergeTarget) => ({
    schemaVersion: 1 as const,
    treeRoot: input.cwd,
    target: {
      repository: target.repository,
      pullRequest: target.pullRequest,
      headSha: target.headSha,
    },
    vehicle: {
      kind: "work-unit" as const,
      slug: SlugSchema.parse(input.workUnit),
      archiveCadence: await archiveCadence(),
    },
  });

  return {
    stateOffBranch: input.store.capabilities.stateOffBranch,
    readClosure: async (workUnit, baseTipSha, expectedHeadSha) => {
      if (!input.store.capabilities.stateOffBranch || input.workItem === undefined) return undefined;
      return readSingletonLandingClosure({ ...input, owner: input.workItem, repositoryId: await input.projectId(),
        workUnit, baseTipSha, expectedHeadSha, act: "merge" });
    },
    ...(input.store.capabilities.stateOffBranch ? {
      validateCheckpointOwnership: async (checkpoint, landed) => {
        const owner = await nativeCheckpointOwner(checkpoint, input.projectId);
        if (landed) {
          if (await currentNamedWorkItem(input.store, owner, input.workUnit) !== null) return;
        } else {
          const selected = (await resolveNamedReviewWorkUnitInvocation(input, input.workUnit)).workItem;
          if (selected?.type === "work-item" && owner.type === "work-item" && selected.uid === owner.uid) {
            await requireCurrentReviewPublication({ ...input, workItem: selected });
            input.workItem = selected;
            return;
          }
        }
        throw new IntegrationBindingChangedError("identity",
          "The selected work-item generation differs from the checkpoint. Recompose its checkpoint, then retry.");
      },
      writeLandingCommit: async (workUnit, sha, checkpoint) => writeWorkUnitLandingCommit({ store: input.store,
        projectId: input.projectId, workUnit, owner: await nativeCheckpointOwner(checkpoint, input.projectId), sha }),
      readArchiveContinuation: async (target, checkpoint) => {
        const prUrl = requestUrls.get(target.pullRequest);
        if (await archiveCadence() === "manual" || prUrl === undefined) return null;
        // only a unit read as archived is spared the archive; one this read cannot place is the archive's own to refuse
        const archived = await nativeCheckpointOwner(checkpoint, input.projectId)
          .then(owner => readWorkUnit(input.reads?.live ?? input.store, input.workUnit, owner))
          .then(read => read.status === "ok" && WorkUnitReadPlacementSchema.safeParse(read.result.placement).data?.kind === "completed",
            () => false);
        return archived ? null : { prUrl };
      },
    } : {}),
    closeoutDelivery: async (target, checkpoint) => {
      if (input.store.capabilities.stateOffBranch) {
        const owner = await nativeCheckpointOwner(checkpoint, input.projectId);
        const named = await (input.reads?.live ?? input.store).lookup({ kind: "slug", slug: SlugSchema.parse(input.workUnit) });
        if (named.status === "refused") {
          if (named.refusal.code === "not-found") return undefined;
          throw new StoreRefusalError(named.refusal, true);
        }
        if (!sameOwner(named.result.reference.owner, owner)) return undefined;
      }
      return closeoutCompletedDelivery(
        { workUnitId: input.workUnit, repository: target.repository, remote: "origin" },
        await composeDeliveryCloseoutDependencies({ cwd: input.cwd, exec: rootExec, rawExec, store: input.store,
          publisher: input.reads?.publisher ?? new RepositoryGitCommonStatePublisher(rootExec, input.cwd),
          baseBranch: (await settings()).settings["branch.base"].trim(), remote: "origin" }));
    },
    readCheckpoint: async (workUnit, handle) => {
      const identity = await (input.reads?.identity() ?? resolveIdentity({ exec: input.exec }));
      if (identity === null) throw new Error("An ARC identity is required to read the integration checkpoint.");
      return readIntegrationCheckpointComposition(
        await integrationCheckpointLocation({ cwd: input.cwd, identity, workUnit, store: input.store, exec: input.exec }),
        handle,
      );
    },
    executeSettlement: async ({ settlementPlan, mergeMethod }) => {
      if (settlementPlan.actions.some(carriesRetiredReviewWork)) throw new FrontlineReviewWorkError("unit");
      return executeSettlementPlan(settlementPlan, {
        settleHosted: (request) => settleHostedFinding(request, { port: hostedPort }),
        settleReviewResponse: ({ request, fixTarget }) => respondToReviewCommand(
          fixTarget === null ? request : { ...request, settledFixTarget: fixTarget },
          respond(),
        ),
      }, { outsideDelivery: mergeMethod.stackPosition === "non-delivery" });
    },
    readStatus: async (workUnit) => {
      const [target, cadence, actualHead] = await Promise.all([
        currentTarget(),
        archiveCadence(),
        input.exec("git", ["rev-parse", "HEAD"], {
          cwd: input.cwd,
          objectAccess: "local-only",
        }).then(({ stdout }) => stdout.trim()),
      ]);
      const snapshot = await lifecycleStorage.readSnapshot();
      if (input.store.capabilities.stateOffBranch) {
        const observed = await readStoredLifecycleSummary({ cwd: input.cwd, store: input.reads?.live ?? input.store, workUnit, owner: input.workItem,
          projectId: input.projectId, archiveCadence: cadence, storageVersion: snapshot.version });
        return { actualHead, lifecycleComplete: observed.summary.complete, lifecycleVersion: observed.recordVersion,
          landingEvidenceUnread: observed.landingEvidenceUnread, target };
      }
      const lifecycle = await readLifecycleSummary(
        input.cwd,
        workUnit,
        cadence,
        snapshot.version,
        snapshot.fs,
      );
      return {
        actualHead,
        lifecycleComplete: lifecycle.complete,
        lifecycleVersion: snapshot.metaVersion(workUnit),
        target,
      };
    },
    readMerged: async (target) => {
      const resolved = await resolveChangeRequest(
        {
          headRef: target.headRef,
          headSha: target.headSha,
          baseRef: target.baseRef,
          acceptableBaseRefs: await resolveAcceptableDeliveryBaseRefs(
            deliveryMemberLookup,
            target.headSha,
          ),
        },
        changeRequestPort,
      );
      if (resolved.state !== "merged-at-head"
        || resolved.targetRef.repository.toLowerCase() !== target.repository.toLowerCase()
        || resolved.candidate.number !== target.pullRequest
        // the resolver also accepts the branch below a stacked change request, and merging there lands nothing on the base
        || resolved.candidate.baseRefName !== (await settings()).settings["branch.base"]) return { merged: false, providerMergeId: null };
      requestUrls.set(resolved.candidate.number, resolved.candidate.url);
      if (!(input.confirmMergeIdentity ?? input.store.capabilities.stateOffBranch)) return { merged: true, providerMergeId: null };
      const confirmed = await confirmPinned(target);
      if (confirmed.state === "merged") return { merged: true, providerMergeId: confirmed.providerMergeId };
      // The landing-link fact reports why no merge commit was confirmed, not that the host reported none.
      return { merged: true, providerMergeId: null, confirmationDetail: confirmed.state === "unmerged"
        ? "Exact merged-state confirmation reported the change request unmerged." : confirmed.detail };
    },
    refreshTarget: async (target) => {
      const current = await liveTarget(target);
      if (
        current.repository.toLowerCase() !== target.repository.toLowerCase()
        || current.pullRequest !== target.pullRequest
        || current.baseRef !== target.baseRef
        || current.headRef !== target.headRef
      ) {
        throw new IntegrationBindingChangedError(
          "target", "The live target no longer identifies the checkpointed change request.",
        );
      }
      return current;
    },
    releaseLock: async (target) => releaseMergeLock(await lockRequest(target), lockPort),
    holdLock: async (target) => holdMergeLock(await lockRequest(target ?? await currentTarget()), lockPort),
    createLockRequest: async (target) => lockRequest(target ?? await currentTarget()),
    observeChecks: async (target, delivery = true) => observeGhVehicleChecks({
      target: { repository: target.repository, pullRequest: target.pullRequest, headSha: target.headSha },
      runner, readSettings: async () => (await settings()).settings, delivery,
    }),
    hostMerge: {
      openPorts: publishedHead => createGhHostHoldPorts(runner, publishedHead),
      // only an exact draft lock lets a draft through, so a value that cannot be read stops one
      readMergeLock: async () => (await settings()).settings["merge.lock"] === "draft" ? "draft" : "none",
      readHeadContainsBase: async (base, head) => {
        const ancestry = await readAncestry(rootExec, base, head);
        return ancestry === "unresolvable" ? null : ancestry === "ancestor";
      },
    },
    resolveMergeMethod: async (repository, stackPosition, baseRef) => resolveMergeMethod(
      MergeMethodSchema.parse((await settings()).settings["merge.strategy"]),
      createGhMergeMethodPolicyPort(runner),
      repository,
      stackPosition,
      baseRef,
    ),
    readConfiguredBase: async () => (await readConfigSettings(input.cwd)).settings["branch.base"],
    readFinalPlan: async (target, admissionOverride) => {
      const config = await readConfigSettings(input.cwd);
      const [drift, observedTarget] = await Promise.all([
        runBaseDrift({
          exec: input.exec,
          baseBranch: config.settings["branch.base"],
          mode: "authoritative",
          ...createCurrentBaseDriftAdapters(
            input.exec,
            input.store,
            workUnitPathTreatmentContext(input.workUnit),
          ),
        }),
        liveTarget(target),
      ]);
      if (drift.baseOid === null || drift.movement === undefined
        || typeof drift.headOid !== "string" || drift.headOid !== observedTarget.headSha) {
        return {
          status: "unavailable",
          target: observedTarget,
          baseOid: drift.baseOid,
          detail: finalBaseMovementUnavailableDetail(drift, observedTarget.headSha),
        };
      }
      const coordinates = {
        repository: observedTarget.repository,
        changeRequest: observedTarget.pullRequest,
        baseRef: observedTarget.baseRef,
        base: drift.baseOid,
        head: observedTarget.headSha,
      };
      const feasibility = await observeGitMergeFeasibility({
        exec: rawExec,
        base: coordinates.base,
        head: coordinates.head,
        classify: createCurrentBaseDriftAdapters(
          input.exec,
          input.store,
          workUnitPathTreatmentContext(input.workUnit),
        ).classifyReconciliation,
      });
      const admission = admissionOverride === undefined
        ? await observeChangeRequestMergeAdmission(coordinates, mergeObservationPort, {
            baseContained: drift.behind === 0,
          })
        : ChangeRequestMergeObservationSchema.parse({ ...coordinates, ...admissionOverride });
      return composeIntegrationFinalPlan({ drift, target: observedTarget, feasibility, admission });
    },
    mergePinned: async (target, method) => {
      let response: z.infer<typeof GitHubMergeResponseSchema> | null = null;
      let mutationDetail: string | null = null;
      let definitiveHostRejection = false;
      try {
        const result = await runner.run([
          "api", `repos/${target.repository}/pulls/${target.pullRequest}/merge`,
          "--method", "PUT",
          "--raw-field", `sha=${target.headSha}`,
          "--raw-field", `merge_method=${method}`,
        ]);
        response = GitHubMergeResponseSchema.parse(JSON.parse(result.stdout) as unknown);
      } catch (error) {
        mutationDetail = failureDetail(error);
        definitiveHostRejection = error instanceof HostedProcessError
          && [405, 409, 422].includes(error.httpStatus ?? 0);
      }
      const confirmation = await confirmPinned(target);
      if (confirmation.state === "merged") {
        return {
          state: "merged",
          target,
          providerMergeId: confirmation.providerMergeId,
        };
      }
      if (confirmation.state === "head-moved") {
        return {
          state: "head-moved",
          target,
          actualHead: confirmation.actualHead,
          detail: confirmation.detail,
        };
      }
      if (confirmation.state === "unavailable") {
        return {
          state: "merge-outcome-unknown",
          target,
          ...(response?.merged === true ? { hostMerged: true as const } : {}),
          mutationDetail: mutationDetail ?? response?.message ?? "The mutating response was not conclusive.",
          confirmationDetail: confirmation.detail,
        };
      }
      if ((mutationDetail !== null && !definitiveHostRejection) || response?.merged === true) {
        return {
          state: "operation-failed",
          target,
          detail: mutationDetail ?? "The host reported success but exact confirmation established no merge.",
        };
      }
      try {
        const policy = await readGhRequiredStatusPolicy(
          runner,
          target.repository,
          target.baseRef,
          AbortSignal.timeout(60_000),
        );
        if (policy.strictCurrentness) {
          const drift = await runBaseDrift({
            exec: input.exec,
            baseBranch: target.baseRef,
            mode: "authoritative",
            ...createCurrentBaseDriftAdapters(
              input.exec,
              input.store,
              workUnitPathTreatmentContext(input.workUnit),
            ),
          });
          if ((drift.verdict === "clean" || drift.verdict === "reconcile")
            && drift.baseOid !== null && drift.headOid === target.headSha && drift.behind > 0) {
            return {
              state: "base-currentness-required",
              target,
              detail: "Applicable target policy requires the head to include the current base.",
            };
          }
        }
      } catch {
        // Unavailable policy or exact base evidence cannot promote an opaque refusal.
      }
      return {
        state: "refused",
        target,
        detail: mutationDetail ?? response?.message
          ?? "The host refused the exact merge without establishing a narrower cause.",
      };
    },
  };
}
