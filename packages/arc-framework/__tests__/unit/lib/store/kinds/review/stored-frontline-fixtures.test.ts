import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";

import {
  bothLanesReplayV1, bothLanesReplayV2, frontlinePolicyBoundaryV1, frontlineResolverBoundaryV1,
  frontlineResolverBoundaryV2, frontlineRespondBoundaryV1, frontlineRespondBoundaryV2,
} from "../../../../../fixtures/stored-frontline/boundaries-and-replay.js";
import { frontlineSettlementCheckpoint } from "../../../../../fixtures/stored-frontline/checkpoints.js";
import {
  candidateMemberEvidence, frontlineActiveStandardEvidence, frontlineDispositionEvidence,
  frontlinePolicyEvidence, uncountedFrontlinePassEvidence,
} from "../../../../../fixtures/stored-frontline/evidence.js";
import {
  frontlineLaneProgress, frontlinePhaseSkip, inFlightFrontlineLane, pendingFrontlineRun,
} from "../../../../../fixtures/stored-frontline/operations.js";
import {
  frontlineCleanOutcome, frontlineFailedOutcome, frontlineSkipDecision,
} from "../../../../../fixtures/stored-frontline/outcomes-and-decisions.js";
import { ReviewDecisionSchema } from "../../../../../../src/lib/store/kinds/review/decision/index.js";
import { decodeReviewEvidence } from "../../../../../../src/lib/store/kinds/review/evidence/index.js";
import { decodeReviewIntegrationBoundary } from "../../../../../../src/lib/store/kinds/review/integration-boundary/index.js";
import { decodeReviewOutcome } from "../../../../../../src/lib/store/kinds/review/outcome/index.js";
import { readIntegrationCheckpointComposition } from "../../../../../../src/scripts/integration/checkpoint-store.js";
import { ReviewInFlightRecordSchema } from "../../../../../../src/scripts/review-gate/core/in-flight-state-schema.js";
import { ReviewOperationStateSchema } from "../../../../../../src/scripts/review-gate/core/operation-state-schema.js";
import { decodePrePublicationReplay } from "../../../../../../src/scripts/review-gate/policy/pre-publication-replay.js";

it("reads stored frontline records with their saved values and refuses an uncounted terminal pass", async () => {
  for (const [name, { bytes, expected }] of Object.entries({ frontlineCleanOutcome, frontlineFailedOutcome })) {
    expect(decodeReviewOutcome(bytes), name).toStrictEqual({ success: true, data: expected });
  }
  expect(ReviewDecisionSchema.parse(JSON.parse(frontlineSkipDecision.bytes))).toStrictEqual(frontlineSkipDecision.expected);

  for (const [name, { bytes, expected }] of Object.entries({
    frontlineDispositionEvidence, candidateMemberEvidence, frontlinePolicyEvidence, frontlineActiveStandardEvidence,
  })) {
    expect(decodeReviewEvidence(bytes), name).toStrictEqual({ success: true, data: expected });
  }
  expect(decodeReviewEvidence(uncountedFrontlinePassEvidence.bytes).success).toBe(uncountedFrontlinePassEvidence.expected);

  for (const [name, { bytes, expected }] of Object.entries({ pendingFrontlineRun, inFlightFrontlineLane })) {
    expect(ReviewInFlightRecordSchema.parse(JSON.parse(bytes)), name).toStrictEqual(expected);
  }
  for (const [name, { bytes, expected }] of Object.entries({ frontlinePhaseSkip, frontlineLaneProgress })) {
    const record = JSON.parse(bytes) as { state: unknown };
    expect(ReviewOperationStateSchema.parse(record.state), name).toStrictEqual(expected);
  }

  for (const [name, { bytes, expected }] of Object.entries({
    frontlineResolverBoundaryV1, frontlineResolverBoundaryV2, frontlineRespondBoundaryV1,
    frontlineRespondBoundaryV2, frontlinePolicyBoundaryV1,
  })) {
    expect(decodeReviewIntegrationBoundary(bytes), name).toStrictEqual({ success: true, data: expected });
  }
  for (const { bytes, expected, version } of [bothLanesReplayV1, bothLanesReplayV2]) {
    expect(decodePrePublicationReplay(bytes, version), `replay token v${version}`).toStrictEqual(expected);
  }

  const { bytes, expected, handle, workItemUid } = frontlineSettlementCheckpoint;
  const root = await mkdtemp(join(tmpdir(), "arc-stored-frontline-"));
  try {
    const folder = join(root, ".internal", "integration-checkpoints", workItemUid);
    const digest = handle.slice(handle.lastIndexOf(":") + 1);
    await mkdir(folder, { recursive: true });
    await writeFile(join(folder, `${digest}.json`), bytes, "utf8");
    await expect(readIntegrationCheckpointComposition({ kind: "identity", root }, handle)).resolves.toStrictEqual(expected);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
