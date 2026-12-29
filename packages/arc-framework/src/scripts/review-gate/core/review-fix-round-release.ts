/**
 * name a fix round's reference on the response results inside the round, and the release's commit message.
 *
 * the round is composed from what the response answered: the source and approved set it recorded, the criteria pass
 * the same approval recorded, and the reply's answers for a published singleton. A result reached by the round's own
 * reference names that reference unchanged, since only it carries the answers.
 *
 * @module
 */
import type { OwnerIdentity } from "../../../lib/store/identity.js";
import type { LaneSubjectLineage } from "./lane-admission.js";
import { reviewFixCommitMessage } from "./review-fix-commit-message.js";
import { bindReviewFixRound, fixRoundAnswers, type ReviewFixRound } from "./review-fix-round.js";
import type { ReviewFixAnswer } from "./review-report-inputs.js";

const ROUND_STATES: ReadonlySet<string> = new Set([
  "ready-to-fix", "singleton-advanced", "singleton-current", "errand-advanced", "errand-current",
]);

interface ApprovedFinding {
  findingId: string;
  title?: string;
  disposition: "fix" | "defer" | "reject";
  verifiedSeverity: string | null;
  sourceVerification: "verified" | "not-supported";
  rationale: string;
}
interface ApprovedSet { dispositionSet: { dispositionSetId: `sha256:${string}`; findings: readonly ApprovedFinding[] } }

interface RoundPayload {
  dispositions?: ApprovedSet;
  criteriaRecord?: { key: { number: number } };
  criteriaFixFindingIds?: readonly string[];
  postPublicationFixAnswers?: readonly ReviewFixAnswer[];
}

/** the `Context:` anchor a vehicle's fix commit names */
function fixRoundCommitContext(vehicle: "singleton" | "errand", owner: OwnerIdentity): string {
  return vehicle === "errand" ? "standalone" : `tasks-${owner.name}.md`;
}

/** compose the release for an approval that has criteria fixes alone */
export function releaseCriteriaFixes(input: {
  repositoryId: string;
  owner: OwnerIdentity;
  criteria: NonNullable<ReviewFixRound["criteria"]>;
  answers?: ReviewFixRound["answers"];
  localCodeReaderUnavailable?: true;
  codeSource?: ReviewFixRound["codeSource"];
}): { fixRound: string; commitMessage: string } {
  return { fixRound: bindReviewFixRound(input),
    commitMessage: reviewFixCommitMessage({ context: fixRoundCommitContext("singleton", input.owner), criteria: input.criteria }) };
}

function headBoundVehicle(lineage: LaneSubjectLineage): "singleton" | "errand" | undefined {
  if (lineage.kind !== "head-bound") return undefined;
  return lineage.vehicleKind === "singleton" || lineage.vehicleKind === "errand" ? lineage.vehicleKind : undefined;
}

function composedRound(input: { request: object; payload: RoundPayload; repositoryId: string; owner: OwnerIdentity;
  vehicle: "singleton" | "errand"; localCodeReaderUnavailable?: true }): ReviewFixRound | undefined {
  const { request, payload } = input;
  const dispositions = "dispositions" in request ? request.dispositions as ApprovedSet : payload.dispositions;
  const source = "source" in request ? request.source as NonNullable<ReviewFixRound["code"]>["source"] : undefined;
  if (dispositions === undefined || source === undefined) return undefined;
  const pass = payload.criteriaRecord?.key.number;
  const findingIds = payload.criteriaFixFindingIds;
  const answers = fixRoundAnswers(payload.postPublicationFixAnswers);
  return { repositoryId: input.repositoryId, owner: input.owner,
    code: { source, dispositionSetId: dispositions.dispositionSet.dispositionSetId },
    ...(pass === undefined || findingIds === undefined ? {} : { criteria: { pass, findingIds: [...findingIds] } }),
    ...(answers === undefined ? {} : { answers }),
    ...(input.localCodeReaderUnavailable === undefined ? {} : { localCodeReaderUnavailable: true as const }) };
}

/**
 * add the round's reference to a result inside the round, and to the release its commit message.
 *
 * a result outside a head-bound singleton or Errand, or one whose source names no exact work item, keeps its shape.
 */
export function stampFixRound<Result extends { state: string; payload: object }>(result: Result, input: {
  request: object; repositoryId: string; owner: OwnerIdentity | undefined; lineage: LaneSubjectLineage; carried?: ReviewFixRound;
  localCodeReaderUnavailable?: true;
}): Result {
  const vehicle = headBoundVehicle(input.lineage);
  const { owner } = input;
  if (!ROUND_STATES.has(result.state) || vehicle === undefined || owner?.type !== "work-item" || owner.uid === undefined) {
    return result;
  }
  const payload = result.payload as RoundPayload;
  const round = input.carried ?? composedRound({ ...input, payload, owner, vehicle });
  if (round === undefined) return result;
  const dispositions = "dispositions" in input.request ? input.request.dispositions as ApprovedSet : payload.dispositions;
  const commitMessage = result.state !== "ready-to-fix" ? undefined : reviewFixCommitMessage({
    context: fixRoundCommitContext(vehicle, owner), dispositionSet: dispositions?.dispositionSet,
    ...(round.criteria === undefined ? {} : { criteria: round.criteria }) });
  return { ...result, payload: { ...result.payload, fixRound: bindReviewFixRound(round),
    ...(commitMessage === undefined ? {} : { commitMessage }) } };
}
