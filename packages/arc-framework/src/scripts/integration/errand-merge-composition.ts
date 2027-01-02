/** Production composition for the exact-effect Errand terminal merge. */

import type { Store } from "../../lib/store/contract.js";
import { createProjectIdentityReader } from "../../lib/store/project-identity.js";
import { createStore } from "../../lib/store/create.js";
import { createDefaultStorePorts } from "../../lib/store/default-ports.js";
import { readStoreTerminalBasis, storeTerminalAcquisitionRefusal, missingStoreTerminalSubject } from "../../lib/errand/store-terminal-basis.js";
import {
  createCurrentBaseDriftAdapters,
} from "../../lib/base-drift/current-adapters.js";
import { readConfigSettings } from "../../lib/config/status-reader.js";
import { runBaseDrift } from "../../lib/git/base-distance.js";
import type { BaseDriftResult } from "../../lib/git/base-drift-types.js";
import {
  observeGitMergeFeasibility,
  type GitExec,
  type GitMergeFeasibility,
} from "../../lib/git/index.js";
import { createRawGitExec } from "../../lib/io-context.js";
import { SlugSchema } from "../../lib/kernel/schema/slug.js";
import { runDerivedLocusStateProbe } from "../../handlers/derived-locus-state-probe.js";
import {
  ChangeRequestMergeObservationSchema,
  observeChangeRequestMergeAdmission,
  onlyOwnRequests,
  type ChangeRequestMergeObservation,
  type OwnChangeRequestResolutionPort,
} from "../review-gate/change-request.js";
import { createGitTreeReadFs } from "../review-gate/hosts/local/git-tree-fs.js";
import { readReviewCheckoutErrandSelection } from "../review-gate/hosts/local/review-errand.js";
import { readActReviewClosure } from "../review-gate/runtime/review-closure.js";
import { createGhOwnChangeRequestResolutionPort } from "../review-gate/hosts/github/change-request.js";
import { createGhChangeRequestMergeObservationPort } from
  "../review-gate/hosts/github/merge-observation.js";
import { GhMergeLockPort } from "../review-gate/hosts/github/merge-lock.js";
import { readMergeLockSetting } from "../review-gate/hosts/local/merge-lock-config.js";
import {
  hostedGhRunner,
  type HostedProcessRunner,
} from "../review-gate/hosted/gh-process.js";
import { evaluateReviewReadiness } from "../review-gate/readiness.js";
import { holdMergeLock, releaseMergeLock } from "../review-gate/merge-lock.js";
import {
  checkpointMovementCause,
  composeCheckpointMovementPlan,
  CheckpointMovementObservationSchema,
} from "./checkpoint.js";
import {
  createIntegrationMergeDependencies,
  finalBaseMovementUnavailableDetail,
} from "./merge-composition.js";
import { IntegrationBindingChangedError, type IntegrationMergeTarget } from "./merge.js";
import { observeHostRunTrees } from "./checkpoint-host-runs.js";
import type {
  ErrandMergeDependencies,
  ErrandMergeFinalPlan,
} from "./errand-merge.js";

/** reduce one exact Errand terminal observation to a movement plan */
export function composeErrandFinalPlan(input: {
  readonly drift: Pick<
    BaseDriftResult,
    "verdict" | "baseOid" | "headOid" | "movement" | "integrationEvidence" | "overlap"
  > & Partial<Pick<BaseDriftResult, "behind">>;
  readonly target: IntegrationMergeTarget;
  readonly feasibility: GitMergeFeasibility;
  readonly admission: ChangeRequestMergeObservation;
}): ErrandMergeFinalPlan {
  if (input.drift.baseOid === null || input.drift.movement === undefined
    || typeof input.drift.headOid !== "string" || input.drift.headOid !== input.target.headSha
    || input.drift.overlap === null
    || (input.drift.verdict !== "clean" && input.drift.verdict !== "reconcile")) {
    return {
      status: "unavailable",
      target: input.target,
      baseOid: input.drift.baseOid,
      detail: typeof input.drift.headOid === "string" && input.drift.headOid !== input.target.headSha
        ? `The authoritative drift head ${input.drift.headOid} does not match the refreshed host head `
          + `${input.target.headSha}.`
        : "The final authoritative base movement could not be established.",
    };
  }
  const observation = CheckpointMovementObservationSchema.parse({
    movement: input.drift.movement,
    ...checkpointMovementCause(input.drift.overlap.status),
    integrationEvidenceComplete: input.drift.integrationEvidence?.coverage === "complete",
    feasibility: input.feasibility,
    admission: input.admission,
  });
  return {
    status: "available",
    target: input.target,
    baseOid: input.drift.baseOid,
    observation,
    plan: composeCheckpointMovementPlan(observation),
    ...(input.drift.behind === undefined ? {} : { headContainsBase: input.drift.behind === 0 }),
  };
}

/** Frame facts used for exact entering Errand selection. */
type MergeIdentityFrame = Pick<Awaited<ReturnType<typeof runDerivedLocusStateProbe>>, "entering" | "identityDiscovery" | "roster">;
/** Current generation of the exact entering Errand. */
export interface CurrentErrandMergeIdentity { readonly slug: ReturnType<typeof SlugSchema.parse>; readonly claimId: string; readonly branch: string; readonly generation: string }
/** Preserve legacy synchronous selection; an explicit store supplies the asynchronous exact proof. */
export function selectCurrentErrandMergeIdentity(frame: MergeIdentityFrame, slug: string): CurrentErrandMergeIdentity;
export function selectCurrentErrandMergeIdentity(frame: MergeIdentityFrame, slug: string, store: Store): Promise<CurrentErrandMergeIdentity>;
export function selectCurrentErrandMergeIdentity(frame: MergeIdentityFrame, slug: string, store?: Store): CurrentErrandMergeIdentity | Promise<CurrentErrandMergeIdentity> {
  return store === undefined ? selectFromCheckout(frame, slug) : selectWithStore(frame, slug, store);
}
/** the row's own evidence could not be read, which says nothing of whether the checkout still holds the Errand */
function evidenceUnread({ diagnostics }: MergeIdentityFrame["roster"][number], recordRead: boolean): boolean {
  // a complete inventory with no entry for the claim shows that it is gone, unless the record itself was read
  return diagnostics.some(({ code, source }) => code === "authority-evidence-unreadable" && (source !== "identity" || recordRead));
}
/** a binding error says that the approved Errand changed; a failed read is a plain error, which a retry can clear */
async function selectWithStore(frame: MergeIdentityFrame, slug: string, store: Store): Promise<CurrentErrandMergeIdentity> {
  if (!store.capabilities.stateOffBranch) return selectFromCheckout(frame, slug);
  if (frame.identityDiscovery.kind !== "store") throw new Error("Independent Store Errands and claims acquisitions are unavailable.");
  const inventory = storeTerminalAcquisitionRefusal(frame.identityDiscovery);
  if (inventory !== null) throw new Error(inventory);
  const row = frame.entering.kind === "selected" ? frame.entering.row : null;
  if (row?.subject?.kind !== "errand" || row.subject.key !== slug) {
    const unresolved = missingStoreTerminalSubject(slug, frame.identityDiscovery.errands.kind === "complete" ? frame.identityDiscovery.errands.diagnostics : []);
    // a checkout that names another subject shows a change, whatever else the listing could not read
    if (unresolved.kind === "refused" && (row?.subject ?? null) === null) throw new Error(unresolved.message);
    return selectFromCheckout(frame, slug, { recordRead: false });
  }
  const basis = await readStoreTerminalBasis({ store, discovery: frame.identityDiscovery, subject: { slug, claimId: row.subject.claimId } });
  if (basis.kind === "refused") throw basis.ended ? new IntegrationBindingChangedError("identity", basis.message) : new Error(basis.message);
  return selectFromCheckout(frame, slug, { recordRead: basis.record !== null });
}
function selectFromCheckout(frame: MergeIdentityFrame, slug: string, storeBasis?: { recordRead: boolean }): CurrentErrandMergeIdentity {
  if (frame.entering.kind !== "selected") {
    throw new Error("The entering checkout does not resolve to one current Errand identity.");
  }
  if (storeBasis === undefined && (frame.identityDiscovery.kind !== "complete" || frame.identityDiscovery.diagnostics.length > 0)) {
    throw new Error("The shared Errand identity basis is incomplete.");
  }
  const row = frame.entering.row;
  if (evidenceUnread(row, storeBasis?.recordRead ?? false)) {
    throw new Error(`The checkout's Errand could not be read. ${row.diagnostics.map(({ message }) => message).join(" ")}`);
  }
  const record = row.identity;
  if (row.kind !== "transient" || row.subject.kind !== "errand"
    || row.subject.key !== slug || record === null
    || record.kind !== "errand" || record.purpose !== "errand"
    || record.key !== slug || record.claimId !== row.subject.claimId
    || record.branch !== row.checkout.branch
    || row.markerGeneration === null) {
    throw new IntegrationBindingChangedError(
      "identity", "The entering checkout no longer proves the exact current Errand generation.",
    );
  }
  const claims = frame.roster.filter((candidate) => candidate.subject?.kind === "errand"
    && candidate.subject.key === slug && candidate.subject.claimId === record.claimId);
  if (claims.length !== 1 || claims[0]?.checkout.path !== row.checkout.path) {
    throw new IntegrationBindingChangedError(
      "identity", "The current Errand identity is claimed by more than one checkout.",
    );
  }
  return {
    slug: SlugSchema.parse(slug),
    claimId: record.claimId,
    branch: record.branch,
    generation: `errand-v1/${slug}/${record.claimId}`,
  };
}

/** Bind the current Errand locus, Git, GitHub, checks, merge policy, lock, and provider ports. */
export function createErrandMergeDependencies(input: {
  readonly cwd: string;
  readonly exec: GitExec;
  readonly identity: string;
  readonly slug: string;
  readonly hostedRunner?: HostedProcessRunner;
  readonly changeRequestPort?: OwnChangeRequestResolutionPort;
  readonly store?: Store;
  readonly reads?: import("../review-gate/runtime/command-reads.js").ReviewCheckoutReads;
  readonly projectId?: () => Promise<string>;
}): ErrandMergeDependencies {
  const slug = SlugSchema.parse(input.slug);
  const store = input.store ?? createStore(createDefaultStorePorts({ checkoutRoot: input.cwd, exec: input.exec, identity: SlugSchema.parse(input.identity) }));
  const projectId = input.projectId ?? createProjectIdentityReader(store);
  const runner = input.hostedRunner ?? hostedGhRunner;
  const common = createIntegrationMergeDependencies({
    cwd: input.cwd,
    exec: input.exec,
    store,
    projectId, reads: input.reads,
    workUnit: slug,
    hostedRunner: runner,
    // Errand cleanup requires an exact landing even where the store writes no landing link
    confirmMergeIdentity: true,
    // a fork can have a branch of this name too, and no request of its own is the one to compare, to merge or to find landed
    changeRequestPort: onlyOwnRequests(input.changeRequestPort ?? createGhOwnChangeRequestResolutionPort(input.exec, input.cwd)),
  });
  const rawExec = input.reads?.rawExec() ?? createRawGitExec(input.cwd);
  const treatment = createCurrentBaseDriftAdapters(input.exec, store);
  const mergeObservationPort = createGhChangeRequestMergeObservationPort(runner);
  const lockPort = (errand?: CurrentErrandMergeIdentity) => new GhMergeLockPort(
    runner,
    (request) => evaluateReviewReadiness(request, {
      fs: createGitTreeReadFs({
        cwd: input.cwd,
        revision: request.target.headSha,
        exec: input.exec,
      }),
      store,
      projectId,
      errand,
    }),
    readMergeLockSetting,
  );
  const lockRequest = (target: IntegrationMergeTarget) => ({
    schemaVersion: 1 as const,
    treeRoot: input.cwd,
    target: {
      repository: target.repository,
      pullRequest: target.pullRequest,
      headSha: target.headSha,
    },
    vehicle: { kind: "errand" as const, slug },
  });

  return {
    readClosure: async (identity, target, baseTipSha) => {
      if (!store.capabilities.stateOffBranch) return undefined;
      const selected = await readReviewCheckoutErrandSelection({ ...input, store });
      if (selected?.record.claimId !== identity.claimId || selected.record.branch !== identity.branch) {
        throw new IntegrationBindingChangedError("identity", "Restore the approved Errand claim in its owning checkout, then retry.");
      }
      return readActReviewClosure({ ...input, store, owner: selected.workItem, repositoryId: await projectId(), baseTipSha, act: "merge",
        expectsCodeRead: true, expectedHeadSha: target.headSha,
        subject: { lineage: { kind: "head-bound", vehicleKind: "errand", vehicleIdentity: identity.claimId, headSha: target.headSha },
          headSha: target.headSha, subjectDigest: null } });
    },
    readCurrentIdentity: async () => {
      const config = await readConfigSettings(input.cwd);
      const frame = await runDerivedLocusStateProbe({
        cwd: input.cwd,
        store,
        projectId,
        identity: input.identity,
        baseBranch: config.settings["branch.base"],
        exec: input.exec,
      });
      return selectCurrentErrandMergeIdentity(frame, slug, store);
    },
    readMerged: target => common.readMerged(target),
    refreshTarget: (target) => common.refreshTarget(target),
    observeChecks: (target) => common.observeChecks(target, false),
    observeHostRuns: (headSha, checks) => observeHostRunTrees({ exec: input.exec, cwd: input.cwd, headSha, checks }),
    resolveMergeMethod: async (repository, baseRef) => common.resolveMergeMethod(repository, "non-delivery", baseRef),
    hostMerge: common.hostMerge,
    readFinalPlan: async (target, admissionOverride) => {
      const config = await readConfigSettings(input.cwd);
      const [drift, observedTarget] = await Promise.all([
        runBaseDrift({
          exec: input.exec,
          baseBranch: config.settings["branch.base"],
          mode: "authoritative",
          ...treatment,
        }),
        common.refreshTarget(target),
      ]);
      if (drift.baseOid === null || drift.movement === undefined
        || typeof drift.headOid !== "string" || drift.headOid !== observedTarget.headSha
        || drift.overlap === null) {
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
        classify: treatment.classifyReconciliation,
      });
      const admission = admissionOverride === undefined
        ? await observeChangeRequestMergeAdmission(coordinates, mergeObservationPort, {
            baseContained: drift.behind === 0,
          })
        : ChangeRequestMergeObservationSchema.parse({ ...coordinates, ...admissionOverride });
      return composeErrandFinalPlan({ drift, target: observedTarget, feasibility, admission });
    },
    releaseLock: async (target, identity) => releaseMergeLock(lockRequest(target), lockPort(identity)),
    holdLock: async (target) => holdMergeLock(lockRequest(target), lockPort()),
    createLockRequest: (target) => Promise.resolve(lockRequest(target)),
    mergePinned: (target, method) => common.mergePinned(target, method),
  };
}
