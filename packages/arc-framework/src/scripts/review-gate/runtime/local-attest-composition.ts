/** Production adapters for the local review attestation command. */
import { createReviewDecisionPort } from "../../../lib/store/kinds/review/decision/access.js";

import { bindReviewSourceReferenceForInvocation } from "./source-invocation.js";
import { resolveReviewInvocation, type ReviewInvocationInput } from "./invocation.js";
import { RepositoryGitCommonStatePublisher } from "../../../lib/git-common-state.js";
import {
  resolveRepositoryIdentity,
  withRepositoryLocalReviewLock,
} from "../hosts/local/git-common-state.js";
import {
  inspectLocalReviewSourceMaterialization,
} from "../hosts/local/review-materialization.js";
import {
  RepositoryLocalReviewSourceSweepAdapter,
} from "../hosts/local/source-sweep.js";
import { LocalForwardReviewReceiptStore } from "../hosts/local/receipt-store.js";
import type { LocalCancelDependencies } from "./local-cancel-command.js";
import type { ForwardReviewReceiptStore } from "../core/ports.js";
import { LocalAttestCommandError, type LocalAttestDependencies } from "./local-attest-command.js";
import { createLocalPrepareDependencies } from "./local-prepare-composition.js";
import { createNativeLocalSourceSweepRecords } from "../hosts/local/source-sweep-records.js";
import { listReviewLaunches } from "../../../lib/store/kinds/review/launch/access.js";
import { reviewLaunchRequestId } from "../../../lib/store/kinds/review/launch/request-id.js";
import { isLiveReviewVehicle, readLiveReviewVehicle } from "../../../lib/store/kinds/review/live-vehicle.js";
import type { LocalReviewState } from "../core/operation-state-schema.js";
import { bindLocalResultConfirmation } from "./local-outcome-receipts.js";

/** Bind local attestation to the same trusted facts and Git-common stores as preparation. */
export function createLocalAttestDependencies(options: ReviewInvocationInput): LocalAttestDependencies & LocalCancelDependencies {
  const input = { ...options, ...resolveReviewInvocation(options) };
  const prepare = createLocalPrepareDependencies(input);
  const publisher = input.reads?.publisher ?? new RepositoryGitCommonStatePublisher(input.exec, input.cwd);
  const sweepAdapter = new RepositoryLocalReviewSourceSweepAdapter(input.exec, input.cwd, input.reads);
  let receiptStore: Promise<ForwardReviewReceiptStore> | null = null;
  const receipts = async () => {
    receiptStore ??= resolveRepositoryIdentity(publisher, undefined, input)
      .then((repositoryId) => new LocalForwardReviewReceiptStore(publisher, repositoryId));
    return receiptStore;
  };
  const release = async (operationId: string, exact = false): Promise<"retained" | "released"> => {
    if (input.store.capabilities.stateOffBranch) {
      const retained = await createNativeLocalSourceSweepRecords({ publisher, store: input.reads?.live ?? input.store,
        projectId: input.projectId, operationIds: [operationId] });
      if (!await retained.canRelease(operationId, input.workItem)) return "retained";
    }
    await sweepAdapter.releaseWithinLock(operationId, exact ? { commonDir: await publisher.resolveCommonDir(), pruneMissing: false } : undefined);
    return "released";
  };

  const decisions = input.store.capabilities.stateOffBranch && input.workItem !== undefined
    ? createReviewDecisionPort(input.reads?.live ?? input.store, input.workItem) : undefined;
  return {
    ...(decisions === undefined ? {} : { decisions }),
    ...(input.workItem === undefined ? {} : { workItem: input.workItem }),
    bindSourceReference: reference => bindReviewSourceReferenceForInvocation(input, reference),
    withLocalReviewLock: (action) => withRepositoryLocalReviewLock(input.exec, input.cwd, action, input.reads),
    operationStore: prepare.operationStore,
    ...(prepare.outcomes === undefined ? {} : { outcomes: prepare.outcomes }),
    sourceStore: prepare.sourceStore,
    receiptStore: {
      readReceipts: async (targetId) => (await receipts()).readReceipts(targetId),
      appendReceipt: async (receipt, expectedLedgerVersion) => (
        (await receipts()).appendReceipt(receipt, expectedLedgerVersion)
      ),
    },
    isHistoricalErrand: state => isPromotedErrandLook(input, state),
    resolveAuthority: async (evaluatorIdentity, memberHeadObjectId, deliveryAdmission, historical) => {
      const { authority } = await prepare.resolveAuthority(evaluatorIdentity, memberHeadObjectId, deliveryAdmission);
      const vehicle = historical?.vehicle;
      return vehicle?.kind === "errand" && vehicle.claimId !== undefined
        ? { ...authority, vehicle: { ...vehicle, claimId: vehicle.claimId } } : authority;
    },
    resolveGuidanceDigest: async (authority, state) => {
      const policy = prepare.resolvePolicy();
      if (policy.status === "unavailable") {
        throw new LocalAttestCommandError("corrupt-state", policy.diagnostics.join(","));
      }
      prepare.validatePolicySelection(policy.binding, authority);
      if (policy.binding.bindingDigest !== state.policyBindingDigest) {
        throw new LocalAttestCommandError("corrupt-state", "local review policy binding changed");
      }
      const assurance = await prepare.composeAssurance(authority);
      if (assurance.status === "refused") {
        throw new LocalAttestCommandError("corrupt-state", assurance.diagnostics.join(","));
      }
      return assurance.guidance.guidanceDigest;
    },
    confirmTarget: (target, confirmed) => confirmed === undefined ? prepare.confirmTarget(target) : prepare.confirmTarget(target, confirmed),
    recordConfirmation: bindLocalResultConfirmation(input, prepare.outcomes),
    inspectMaterialization: (source) => inspectLocalReviewSourceMaterialization({
      exec: input.exec,
      source,
    }),
    releaseMaterialization: async operationId => { await release(operationId); },
    releaseCancelledMaterialization: operationId => release(operationId, true),
    now: () => new Date().toISOString(),
  };
}


async function isPromotedErrandLook(input: ReturnType<typeof resolveReviewInvocation>, state: LocalReviewState): Promise<boolean> {
  const owner = input.workItem;
  if (owner === undefined || state.vehicle.kind !== "errand" || state.vehicle.claimId === undefined || !input.store.capabilities.stateOffBranch) return false;
  const store = input.reads?.live ?? input.store;
  const vehicle = await readLiveReviewVehicle(store, owner);
  if (vehicle === undefined || isLiveReviewVehicle(vehicle, "errand")) return false;
  const requestId = reviewLaunchRequestId({ kind: "local", operationId: state.operationId,
    evaluatorRequestId: state.requestId, logicalPass: state.logicalPass, retryGeneration: state.retryGeneration });
  return (await listReviewLaunches(store, owner)).some(({ value }) =>
    value.binding.kind === "errand" && value.binding.headSha === state.target.headSha
    && value.repositoryId === state.repositoryId && value.codeRead?.kind === "local" && value.codeRead.requestId === requestId);
}
