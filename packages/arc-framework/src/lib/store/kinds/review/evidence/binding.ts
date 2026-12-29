/** Canonical response ownership projected from the resolved approval record. */
import type { ApprovedDispositionRecord } from "../../../../../scripts/review-gate/core/advisory-records.js";
import type { OwnerIdentity } from "../../../identity.js";
import type { ReviewOutcome } from "../outcome/schema.js";
import type { ReviewEvidence } from "./schema.js";

/** preserve the resolved vehicle binding at approval */
export function reviewEvidenceBindingForRecord(record: ApprovedDispositionRecord): ReviewEvidence["binding"] {
  if (record.singleton !== undefined) return { kind: "singleton", singleton: record.singleton };
  if (record.errand !== null) return { kind: "errand", errand: record.errand };
  if (record.candidate !== null && record.deliveryMember !== null) {
    return { kind: "candidate-member", candidate: record.candidate, deliveryMember: record.deliveryMember };
  }
  if (record.candidate !== null) return { kind: "candidate", candidate: record.candidate };
  return record.deliveryMember === null ? null : { kind: "delivery-member", deliveryMember: record.deliveryMember };
}

/** check a singleton binding against the producer's storage owner, vehicle and reviewed head */
export function singletonBindingMatchesProducer(binding: ReviewEvidence["binding"], owner: OwnerIdentity, outcome: ReviewOutcome): boolean {
  if (binding?.kind !== "singleton") return true;
  return owner.type === "work-item" && owner.uid === binding.singleton.uid
    && outcome.target.headSha === binding.singleton.headSha && outcome.target.kind === "change-set"
    && outcome.lane === "standard" && outcome.local?.vehicle.kind !== "errand"
    && outcome.local?.vehicle.kind !== "delivery-member" && outcome.hosted?.vehicle === undefined
    && !(outcome.lineage.kind === "head-bound" && outcome.lineage.vehicleKind === "errand");
}
