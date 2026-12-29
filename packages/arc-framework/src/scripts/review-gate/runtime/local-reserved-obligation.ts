/** Bind ordinary work-unit preparation and replay to the live reserved review obligation. */
import type { ReviewIntegrationBoundary } from "../../../lib/store/kinds/review/integration-boundary/schema.js";
import { readSubmissionBoundaryVersioned, readStoredSubmissionBoundary, type SubmissionBoundaryReadOptions } from "../../../lib/store/kinds/review/integration-boundary/access.js";
import type { ReviewInvocationInput } from "./invocation.js";
import type { LocalReviewAuthority } from "../core/local-review-authority.js";
import { canonicalize } from "../../../lib/kernel/index.js";
import type { LaneSubjectLineage } from "../core/lane-admission.js";
import type { LocalReviewState } from "../core/operation-state-schema.js";
import { resolveReviewRouting } from "../policy/routing.js";
import { projectStandardReviewObligation } from "../policy/standard-review-projection.js";
import type { StandardReviewObligationProjection } from "../policy/standard-review-projection-schema.js";
import type { LocalPrepareDependencies, LocalPrepareRequest } from "./local-prepare.js";
import { LocalPrepareCommandError } from "./local-prepare-error.js";
import type { ReviewNextPassInput } from "../policy/review-next-pass.js";
import { readLocalReviewLiveContext } from "../hosts/local/live-context.js";
import { rethrowNativeRefusal } from "../../../lib/store/native-refusal.js";

/** Read one work unit's current Candidate boundary, optionally requiring an already resolved lineage. */
export async function readLocalWorkUnitBoundary(
  cwd: string, workUnitId: string, candidateId?: string, options?: SubmissionBoundaryReadOptions,
): Promise<ReviewIntegrationBoundary> {
  const boundary = (await readSubmissionBoundaryVersioned(cwd, workUnitId, options)).boundary;
  if (boundary === null || boundary.workUnit !== workUnitId) {
    throw new Error("Candidate lineage authority is unavailable for local review");
  }
  if (candidateId !== undefined && boundary.candidateId !== candidateId) {
    throw new LocalPrepareCommandError("reserved design-unit Candidate lineage changed before preparation");
  }
  return boundary;
}

/** Admit private Candidate delta coverage only while its matching boundary remains in pre-publication. */
export async function readLocalDeltaAdmissionSurface(input: ReviewInvocationInput & {
  readonly lineage: LaneSubjectLineage;
  readonly workUnitId?: string;
  readonly pullRequest: number | null;
}): Promise<NonNullable<ReviewNextPassInput["deltaAdmission"]>["surface"]> {
  const { lineage, pullRequest } = input;
  if (lineage.kind === "head-bound" && lineage.vehicleKind === "errand" && pullRequest !== null) {
    return "open-pr-errand";
  }
  if (lineage.kind !== "candidate" || input.workUnitId === undefined || pullRequest !== null) return "ordinary";
  const boundary = await readLocalWorkUnitBoundary(input.cwd, input.workUnitId, lineage.candidateId,
    { store: input.store, exec: input.exec, owner: input.workItem })
    .catch((error: unknown) => { rethrowNativeRefusal(error); return null; });
  if (boundary === null || boundary.locus === "publication-pending" || boundary.locus === "hosted-review-pending"
    || boundary.locus === "delivery-status-required") return "ordinary";
  const live = await readLocalReviewLiveContext(input).catch((error: unknown) => { rethrowNativeRefusal(error); return null; });
  return live?.meta?.state === "Active" && live.context.workUnit?.identity === input.workUnitId
    ? "pre-publication" : "ordinary";
}

/** Return the live reservation's policy for an ordinary work-unit review in the same Candidate lineage. */
export async function readReservedWorkUnitObligation(
  cwd: string, vehicle: LocalReviewAuthority["vehicle"], lineage: LaneSubjectLineage,
  options?: SubmissionBoundaryReadOptions,
): Promise<StandardReviewObligationProjection | undefined> {
  if (vehicle.kind !== "work-unit") return undefined;
  if (lineage.kind === "head-bound" && lineage.vehicleKind === "singleton") {
    const boundary = await readStoredSubmissionBoundary(cwd, vehicle.identity, options);
    return boundary?.schemaVersion === 3 && boundary.headSha === lineage.headSha ? boundary.reservation?.obligation : undefined;
  }
  if (lineage.kind !== "candidate")
    throw new LocalPrepareCommandError("reserved design-unit Candidate lineage is unavailable");
  const boundary = await readLocalWorkUnitBoundary(cwd, vehicle.identity, lineage.candidateId, options);
  return boundary.reservation?.obligation;
}

function obligationFields(projection: StandardReviewObligationProjection) {
  const { obligation, reasons, rubricVersion, rubricDigest, retrigger, count } = projection;
  return { obligation, reasons: [...reasons].sort(), rubricVersion, rubricDigest, retrigger, count };
}

/** Require caller routing and replayed requirements to denote the reservation's same logical policy. */
export function assertReservedLocalObligation(
  reserved: StandardReviewObligationProjection,
  observed: StandardReviewObligationProjection,
): void {
  if (canonicalize(obligationFields(reserved)) !== canonicalize(obligationFields(observed))) {
    throw new LocalPrepareCommandError("local review routing does not match the reserved design-unit obligation");
  }
}

/** Re-confirm the live reservation before a pending or completed operation can answer ordinary local prepare. */
export async function confirmReservedLocalReplay(input: {
  readonly request: Pick<LocalPrepareRequest, "routingFacts">;
  readonly state: Pick<LocalReviewState, "deliveryAdmission" | "vehicle" | "requirement" | "request">;
  readonly lineage: LaneSubjectLineage;
  readonly dependencies: Pick<LocalPrepareDependencies,
    "readReservedWorkUnitObligation" | "resolveAuthority" | "composeAssurance">;
}): Promise<void> {
  if (input.state.deliveryAdmission !== undefined || input.state.vehicle.kind !== "work-unit") return;
  const reserved = await input.dependencies.readReservedWorkUnitObligation(input.state.vehicle, input.lineage);
  if (reserved === undefined) return;
  assertReservedLocalObligation(reserved, input.state.requirement);
  const { authority } = await input.dependencies.resolveAuthority(input.state.request.evaluatorIdentity);
  const assurance = await input.dependencies.composeAssurance(authority);
  if (assurance.status === "refused") {
    throw new LocalPrepareCommandError("reserved design-unit review assurance is unavailable: "
      + assurance.diagnostics.join("; "));
  }
  const routed = projectStandardReviewObligation(resolveReviewRouting({ schemaVersion: 1, ...input.request.routingFacts,
    changeSetState: "known", assurance: assurance.assurance, activity: assurance.activity }).decision);
  assertReservedLocalObligation(reserved, routed);
}
