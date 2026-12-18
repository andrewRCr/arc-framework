/** launch bindings for fixtures that seed the corresponding native admission or outcome */
import { randomUUID } from "node:crypto";
import type { Store } from "../../../src/lib/store/contract.js";
import { RecordVersionSchema, type OwnerIdentity } from "../../../src/lib/store/identity.js";
import { createReviewLaunch } from "../../../src/lib/store/kinds/review/launch/access.js";
import { recordLocalResultConfirmation } from "../../../src/lib/store/kinds/review/launch/local-confirmation.js";
import { reviewLaunchRequestId, reviewOutcomeLaunchRequestId } from "../../../src/lib/store/kinds/review/launch/request-id.js";
import type { ReviewLaunchCodeRead } from "../../../src/lib/store/kinds/review/launch/schema.js";
import type { ReviewOutcome } from "../../../src/lib/store/kinds/review/outcome/schema.js";
import type { HostedAdmission } from "../../../src/scripts/review-gate/hosted/request.js";

function seedReviewLaunch(store: Store, owner: OwnerIdentity, input: {
  repositoryId: string; headSha: string; recordedAt: string; codeRead: ReviewLaunchCodeRead; errand: boolean;
}) {
  const { repositoryId, headSha, recordedAt, codeRead, errand } = input;
  if (owner.type !== "work-item" || owner.uid === undefined) throw new Error("Expected a native owner generation");
  const header = { schemaVersion: 1 as const, id: randomUUID(), repositoryId, recordedAt, codeRead };
  const version = RecordVersionSchema.parse("fixture-review-artifact");
  return createReviewLaunch(store, owner, errand ? { ...header, binding: { kind: "errand", headSha } } : {
    ...header, binding: { kind: "singleton", singleton: { workUnit: owner.name, uid: owner.uid, headSha } },
    criteria: [], artifacts: { design: [{ part: "spec", version }], taskList: version },
  }, []);
}

/** bind a fixture admission to its observed base and launch request */
export async function seedHostedReviewLaunch(store: Store, owner: OwnerIdentity, admission: HostedAdmission, recordedAt: string) {
  const { repositoryId, logicalPass, reviewTarget: { headSha, baseRef, diffBaseSha } } = admission;
  return seedReviewLaunch(store, owner, { repositoryId, headSha, recordedAt, errand: admission.vehicle?.kind === "errand",
    codeRead: { kind: "hosted", logicalPass, retryGeneration: 0,
      requestId: reviewLaunchRequestId({ kind: "hosted", hostedAdmissionId: admission.admissionId, logicalPass, retryGeneration: 0 }),
      admission: { headSha, admittedBase: baseRef, earlierStartingPoint: null,
        observation: { baseTipSha: diffBaseSha, mergeBaseSha: diffBaseSha, pullRequestBase: baseRef } },
    },
  });
}

/** bind and confirm the exact finished local result exercised by a fixture */
export async function seedLocalReviewLaunch(store: Store, owner: OwnerIdentity, outcome: ReviewOutcome) {
  const requestId = reviewOutcomeLaunchRequestId(outcome);
  if (outcome.local === undefined || requestId === null) throw new Error("Expected a local result");
  const { target: { repositoryId, headSha, diffBaseSha }, logicalPass, retryGeneration, endedAt } = outcome;
  const seeded = await seedReviewLaunch(store, owner, { repositoryId, headSha, recordedAt: endedAt,
    errand: outcome.local.vehicle.kind === "errand",
    codeRead: { kind: "local", orderedRead: null, logicalPass, retryGeneration, requestId, baseTipSha: diffBaseSha },
  });
  await recordLocalResultConfirmation(store, owner, outcome, endedAt);
  return seeded;
}
