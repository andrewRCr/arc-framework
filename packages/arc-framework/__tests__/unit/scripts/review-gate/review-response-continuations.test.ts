/** what a response's printed command asks its caller to add, for exactly what the result still owes */
import { describe, expect, it } from "vitest";

import { responsePolicyRequestFixture } from "../../../fixtures/review-response-policy.js";
import { joinPendingCriteria } from "../../../../src/scripts/review-gate/core/review-local-continuations.js";
import { withLocalReaderJudgment } from "../../../../src/scripts/review-gate/hosted/hosted-continuations.js";
import { StandardReviewPolicyCommandRequestSchema } from "../../../../src/scripts/review-gate/policy/review-policy-driver.js";
import { responseApproval } from "../../../../src/scripts/review-gate/review-respond-continuations.js";

const launchId = "5f0d3c1e-2b7a-4c55-9a51-3a6f1d2c9e10";
const paths = (continuation: { supply?: { path: string[] }[] } | undefined) => (continuation?.supply ?? []).map(entry => entry.path.join("."));

describe("the response to a local read's findings", () => {
  const source = { kind: "attested-local", receiptRef: "receipt-1" };
  const findings = { state: "findings", nextAction: "respond", payload: { operationId: "local-1", responseSource: source } } as never;

  it("binds the pending criteria read's launch and asks for its record and findings", async () => {
    const { continuation } = await joinPendingCriteria(findings, operationId =>
      Promise.resolve(operationId === "local-1" ? launchId : undefined)) as { continuation: { stdin: unknown; supply: { path: string[] }[] } };
    expect(continuation.stdin).toEqual({ schemaVersion: 1, source, criteria: { launchId } });
    expect(paths(continuation)).toEqual(["report", "proposal", "criteria.record", "criteria.findings"]);
  });

  it("leaves a result alone where no criteria read is pending, or where it reports no findings", async () => {
    const clean = { state: "advisory-complete", nextAction: "none", payload: {} } as never;
    expect(await joinPendingCriteria(findings, () => Promise.resolve(undefined))).toBe(findings);
    expect(await joinPendingCriteria(clean, () => Promise.reject(new Error("a clean read looks nothing up")))).toBe(clean);
  });
});

describe("the reply to an ask after publication", () => {
  const ask = { reference: `sha256:${"a".repeat(64)}`, revision: `sha256:${"b".repeat(64)}` };
  const request = { schemaVersion: 1, source: { kind: "hosted", attemptRef: "attempt-1" } };

  it("asks for an answer to each question the ask put, and carries none itself", () => {
    const reply = responseApproval(request, ask, false, [{ read: "code", findingId: "report:F1" }, { read: "criteria", findingId: "gap:F2" }]);
    const answers = reply.supply?.find(entry => entry.path.join(".") === "reply.postPublicationFixAnswers");
    expect(answers?.detail).toContain("code report:F1, criteria gap:F2");
    expect(JSON.stringify(reply.stdin)).not.toContain("postPublicationFixAnswers");
  });

  it("asks for none where the ask put no question", () => {
    expect(paths(responseApproval(request, ask, false))).toEqual(["reply.groupIds", "reply.approval", "reply.policyRequest"]);
  });
});

describe("the lane request an approval submits", () => {
  const ask = { reference: `sha256:${"a".repeat(64)}`, revision: `sha256:${"b".repeat(64)}` };
  const source = { kind: "attested-local", receiptRef: "receipt-1" };
  const policyRequest = StandardReviewPolicyCommandRequestSchema.parse(responsePolicyRequestFixture({ headSha: "c".repeat(40) }));

  it("travels whole in the reply, or beside the approved set where the ask has no reference", () => {
    const reply = responseApproval({ schemaVersion: 1, source }, ask, false, [], { policyRequest });
    expect(reply.stdin).toMatchObject({ source, reply: { action: "approve", policyRequest } });
    expect(paths(reply)).toEqual(["reply.groupIds", "reply.approval"]);
    const approved = responseApproval({ schemaVersion: 1, source }, undefined, false, [], { policyRequest });
    expect(approved.stdin).toEqual({ schemaVersion: 1, source, policyRequest });
    expect(paths(approved)).toEqual(["dispositions"]);
  });

  it("asks for the pass past the ceiling only where the ask offers it, spelling out the grant", () => {
    const ceiling = { exhaustedPassCount: 1, nextPass: 2 };
    const reply = responseApproval({ schemaVersion: 1, source }, ask, false, [], { policyRequest, pass: { ...ceiling, pastCeiling: true } });
    expect(paths(reply)).toEqual(["reply.groupIds", "reply.approval", "reply.policyRequest.ceilingOverride",
      "reply.conditionalNextPassAuthorization"]);
    expect(reply.supply?.at(2)?.detail).toContain(JSON.stringify({ target: policyRequest.target, lane: "standard", ...ceiling }));
    expect(reply.stdin).not.toHaveProperty("reply.policyRequest.ceilingOverride");
  });

  it("asks for a pass within the ceiling by its choice alone, with no grant for the lane request", () => {
    const counts = { exhaustedPassCount: 1, nextPass: 2 };
    const reply = responseApproval({ schemaVersion: 1, source }, ask, false, [], { policyRequest, pass: { ...counts, pastCeiling: false } });
    expect(paths(reply)).toEqual(["reply.groupIds", "reply.approval", "reply.conditionalNextPassAuthorization"]);
    expect(reply.supply?.at(2)?.detail).toContain(JSON.stringify(counts));
  });

  it("stays the session's to compose where none is offered, and is absent from a criteria read's own response", () => {
    expect(paths(responseApproval({ schemaVersion: 1, source }, undefined, false))).toEqual(["dispositions", "policyRequest"]);
    expect(paths(responseApproval({ schemaVersion: 1, source }, ask, true))).toEqual(["reply.groupIds", "reply.approval"]);
  });
});

describe("the response to a hosted read's findings", () => {
  it("leaves a result that reports none, and a stack member's, as they were", async () => {
    const pending = { state: "pending" };
    const readsLocally = () => Promise.reject(new Error("no local reader is in question"));
    expect(await withLocalReaderJudgment(pending, {}, readsLocally)).toBe(pending);
  });
});
