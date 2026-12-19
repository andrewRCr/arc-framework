/** Shared checkout vehicle, lineage, and Candidate inheritance resolution for local review consumers. */
import { readConfigSettings } from "../../../lib/config/status-reader.js";
import { readStoredSubmissionBoundary } from "../../../lib/store/kinds/review/integration-boundary/access.js";
import { olderSingletonBoundary, readSingletonPublicationOwner, singletonPublicationLineage } from "./singleton-publication.js";
import { resolveReviewInvocation, type ReviewInvocationInput } from "./invocation.js";
import type { CandidateManagedRecordV1, CandidateSupersessionAncestor } from "../../../lib/work-unit/candidate-attestation.js";
import { LaneSubjectLineageSchema } from "../core/lane-admission.js";
import { resolveLocalReviewVehicle } from "../hosts/local/review-authority.js";
import { RepositoryDeliveryMemberLookup } from "../hosts/local/delivery-member-lookup.js";
import { corroborateLocalReviewOwner, type ResolvedLocalReviewLiveContext } from "../hosts/local/live-context.js";
import { readLocalWorkUnitBoundary } from "./local-reserved-obligation.js";
import type { LocalPrepareDependencies } from "./local-prepare.js";

/** Existing Candidate record and validated inheritance reads supplied by the repository adapter. */
export interface LocalReviewCandidateReader {
  readonly read: (workUnitId: string) => Promise<CandidateManagedRecordV1 | null>;
  readonly readSupersessionAncestors: (workUnitId: string, candidateId: string) => Promise<readonly CandidateSupersessionAncestor[]>;
}

/** Bind the same authenticated subject resolver to prepare and read-only commands. */
export function createLocalReviewSubjectResolver(input: ReviewInvocationInput & {
  readonly readOnly?: boolean;
  readonly candidateReader: LocalReviewCandidateReader;
  readonly readLive: () => Promise<ResolvedLocalReviewLiveContext>;
}): Pick<LocalPrepareDependencies, "resolveVehicle" | "resolveLineage" | "resolveSupersessionAncestors"> {
  const memberLookup = new RepositoryDeliveryMemberLookup(input);
  const readLive = async () => {
    const live = await input.readLive();
    if (input.store?.capabilities.stateOffBranch) corroborateLocalReviewOwner(input.workItem, live);
    return live;
  };
  return {
    resolveVehicle: (memberHeadObjectId, deliveryAdmission) => resolveLocalReviewVehicle({
      ...(memberHeadObjectId === undefined ? {} : { memberHeadObjectId }),
      ...(deliveryAdmission === undefined ? {} : { deliveryAdmission }),
    }, { readLiveContext: async () => (await readLive()).context, memberLookup }),
    resolveLineage: async (vehicle, headSha, deliveryAdmission, member) => {
      if (vehicle.kind === "delivery-member") {
        if (member === undefined) {
          throw new Error("delivery-member lineage authority is unavailable");
        }
        return LaneSubjectLineageSchema.parse({
          kind: "delivery-member",
          planId: deliveryAdmission?.vehicle.planId ?? member.planId,
          workUnitId: deliveryAdmission?.vehicle.workUnitId ?? member.workUnitId,
          deliverableId: deliveryAdmission?.vehicle.deliverableId ?? member.deliverableId,
        });
      }
      if (vehicle.kind === "work-unit") {
        const lineage = await boundSingletonLineage(input, vehicle.identity, headSha);
        if (lineage !== undefined) return lineage;
        const boundary = await readLocalWorkUnitBoundary(input.cwd, vehicle.identity, undefined,
          { store: input.store, exec: input.exec, owner: input.workItem });
        return LaneSubjectLineageSchema.parse({
          kind: "candidate",
          candidateId: boundary.candidateId,
        });
      }
      const claim = (await readLive()).context.errand;
      if (claim?.identity !== vehicle.identity || claim.claimId !== vehicle.claimId) {
        throw new Error("Errand claim authority is unavailable for local review");
      }
      return LaneSubjectLineageSchema.parse({
        kind: "head-bound",
        vehicleKind: "errand",
        vehicleIdentity: claim.claimId,
        headSha,
      });
    },
    resolveSupersessionAncestors: (workUnitId, candidateId) => input.candidateReader.readSupersessionAncestors(workUnitId, candidateId),
  };
}

async function boundSingletonLineage(input: ReviewInvocationInput, name: string, headSha: string) {
  if (input.store?.capabilities.stateOffBranch !== true) return undefined;
  const stored = await readStoredSubmissionBoundary(input.cwd, name, { ...input, owner: input.workItem });
  if (stored?.schemaVersion === 3) return singletonPublicationLineage(stored.ownerUid, headSha);
  const invocation = { ...input, ...resolveReviewInvocation(input) };
  const { settings } = await readConfigSettings(input.cwd);
  const owner = await readSingletonPublicationOwner(invocation, name, settings["branch.base"]);
  if (owner === null) return undefined;
  if (stored !== null) throw olderSingletonBoundary(name);
  return singletonPublicationLineage(owner.uid, headSha);
}
