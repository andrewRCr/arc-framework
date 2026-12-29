import { expect } from "vitest";
import { handleReviewStop } from "../../src/handlers/review-stop.js";
import { ReviewStopCommandEnvelopeSchema } from "../../src/scripts/review-gate/core/review-stop-continuation.js";

/** record an exact stop through the JSON handler and return its durable decision */
export async function acceptReviewStop(cwd: string, invocation?: Parameters<typeof handleReviewStop>[3]) {
  const call = async (request: unknown) => {
    let output = "";
    await handleReviewStop("-", { resolveRoot: () => cwd, readText: async () => JSON.stringify(request),
      write: text => { output += text; }, setExitCode: code => { expect(code, output).toBe(0); } }, undefined, invocation);
    return ReviewStopCommandEnvelopeSchema.parse(JSON.parse(output));
  };
  const offer = await call({ schemaVersion: 1, action: "offer" });
  if (offer.state !== "offered") throw new Error("Expected a stop offer");
  const recorded = await call({ schemaVersion: 1, action: "accept", offerReference: offer.payload.offerReference,
    judgment: { mode: "owner-accepted", covers: "The remaining review.", reason: "Accept publication risk." } });
  if (recorded.state !== "owner-accepted") throw new Error("Expected a recorded stop");
  return recorded.payload;
}
