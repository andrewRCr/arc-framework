import type { OwnerIdentity } from "../../../src/lib/store/identity.js";
import type { HostedRequestOwnerIndex } from "../../../src/scripts/review-gate/hosts/local/hosted-request-owner-index.js";
import { recordHostedRequestAdmission } from "../../../src/scripts/review-gate/lane-progress-hosted-request.js";

type Admission = Pick<Parameters<typeof recordHostedRequestAdmission>[1],
  "repositoryId" | "lineage" | "request" | "progressVehicle" | "reviewTarget" | "requirement" | "actorIdentity" | "now">;

/** seed the terms reservation and pending admission a launch-less request left before dispatch */
export async function recordOlderHostedAdmission(store: Parameters<typeof recordHostedRequestAdmission>[0],
  index: HostedRequestOwnerIndex, workItem: OwnerIdentity, input: Admission): Promise<void> {
  const { repositoryId, lineage, request } = input;
  const admission = await recordHostedRequestAdmission(store, {
    ...input,
    authorizeCapacity: async ({ logicalPass, progress }) => {
      const reserved = await index.reserve({ repositoryId, lineage, request, workItem, logicalPass,
        completedPassesAtAdmission: progress?.completedPasses ?? 0, oldAdmissionAbsent: async () => false,
        oldPassCompleted: async () => false });
      if (reserved !== "reserved") throw new Error("Expected the older admission's reservation");
    },
  });
  if (admission.state !== "admitted") throw new Error("Expected the older admission to be pending");
}
