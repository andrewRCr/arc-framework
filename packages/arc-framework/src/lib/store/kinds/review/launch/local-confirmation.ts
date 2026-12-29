/** durable head confirmations for launched local receipts */
import type { Store } from "../../../contract.js";
import type { OwnerIdentity } from "../../../identity.js";
import { createReviewDecisionPort } from "../decision/access.js";
import { reviewFactListingError } from "../fact-access.js";
import { reviewOutcomeKey } from "../outcome/key.js";
import type { ReviewOutcome } from "../outcome/schema.js";
import type { ReviewDecisionPort } from "../../../../../scripts/review-gate/core/ports.js";
import { listReviewLaunches } from "./access.js";
import { reviewOutcomeLaunchRequestId } from "./request-id.js";

/** read the exact outcome keys the local attestor confirmed at their heads */
export async function readConfirmedLocalResults(decisions: Pick<ReviewDecisionPort, "list">): Promise<ReadonlySet<string>> {
  const history = await decisions.list();
  if (history.status !== "complete") throw reviewFactListingError(history);
  return new Set(history.records.flatMap(({ value }) => value.choice.kind === "local-result-confirmed"
    ? [value.choice.outcomeKey] : []));
}

/** record a launched outcome after the caller confirmed its still-current head and tree */
export async function recordLocalResultConfirmation(store: Store, owner: OwnerIdentity,
  outcome: ReviewOutcome, decidedAt: string): Promise<void> {
  if (outcome.local?.receipt === undefined || outcome.lane !== "standard" || outcome.lineage.kind === "delivery-member") return;
  const requestId = reviewOutcomeLaunchRequestId(outcome);
  if (requestId === null) return;
  const launches = await listReviewLaunches(store, owner);
  if (!launches.some(({ value }) => value.repositoryId === outcome.target.repositoryId
    && value.codeRead?.kind === "local" && value.codeRead.requestId === requestId)) return;
  await createReviewDecisionPort(store, owner).create({
    schemaVersion: 1, lane: outcome.lane,
    subject: { lineage: outcome.lineage, headSha: outcome.target.headSha, subjectDigest: null },
    choice: { kind: "local-result-confirmed", requestId, outcomeKey: reviewOutcomeKey(outcome) },
    basis: null, decidedBy: null, decidedAt,
  });
}
