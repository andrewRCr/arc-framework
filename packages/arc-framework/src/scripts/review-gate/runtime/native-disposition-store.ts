/** Command-compatible approved response access over native evidence publishers. */
import type { ApprovedDispositionRecordStore, ApprovedDispositionRecordIndex } from "../core/ports.js";
import { publishNativeReviewPerformance } from "./native-review-performance.js";
import { isLiveReviewVehicle, type LiveReviewVehicle } from "../../../lib/store/kinds/review/live-vehicle.js";
import type { ConfirmResponseHeadContinuation } from "../core/response-head-continuation.js";
import { publishNativeReviewApproval } from "./native-review-approval.js";
import { currentApprovedDispositionNode } from "../core/advisory-records.js";
import type { ApprovedDispositionRecord } from "../core/advisory-records.js";
import { publishNativeReviewSuccessor, type NativeReviewSuccessorInput } from "./native-review-successor.js";

/** One invocation's checked store, producer facts, and execution reader. */
type NativeDispositionStoreInput = Omit<NativeReviewSuccessorInput, "record" | "heldPassSaved"> & {
  confirmResponseHeadContinuation?: ConfirmResponseHeadContinuation;
  readVehicle?: () => Promise<LiveReviewVehicle | undefined>;
};

/** Persist complete response facts while composing existing command reads from portable evidence. */
export class NativeApprovedDispositionRecordStore implements ApprovedDispositionRecordStore, ApprovedDispositionRecordIndex {
  constructor(private readonly input: NativeDispositionStoreInput) {}
  readDispositionRecord(operationId: string): Promise<ApprovedDispositionRecord | null> {
    return this.input.evidence.readDispositionRecord(operationId);
  }
  listDispositionRecords(): Promise<readonly ApprovedDispositionRecord[]> {
    return this.input.evidence.listDispositionRecords();
  }
  async appendDispositionRecord(record: ApprovedDispositionRecord, heldPassSaved?: true): Promise<{ dispositionRecordRef: string }> {
    const { readVehicle } = this.input;
    if (record.errand !== null && readVehicle !== undefined && !isLiveReviewVehicle(await readVehicle(), "errand")) {
      throw new Error("This Errand's review has ended. Size the promoted design unit and launch its own review before approving any fixes.");
    }
    const node = currentApprovedDispositionNode(record);
    const fixResponse = node.singletonFixResponse ?? node.errandFixResponse ?? node.deliveryMemberFixResponse;
    const written = fixResponse !== null
      ? await publishNativeReviewPerformance({ ...this.input, record, performance: { schemaVersion: 1,
        producerId: record.operationId, dispositionSetId: node.approvedDisposition.dispositionSet.dispositionSetId,
        originatingHeadSha: fixResponse.oldTarget.headSha, producedHeadSha: fixResponse.newTarget.headSha,
        performedAt: this.input.now() } })
      : node.predecessorDispositionSetId === null
      ? await publishNativeReviewApproval({ ...this.input, record, heldPassSaved })
      : await publishNativeReviewSuccessor({ ...this.input, record, heldPassSaved });
    return { dispositionRecordRef: JSON.stringify(written.reference) };
  }
}
