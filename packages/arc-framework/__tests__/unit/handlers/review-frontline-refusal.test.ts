import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, it } from "vitest";
import { handleReviewReduce, handleReviewRespond } from "../../../src/handlers/review.js";
import { TransientIdentityRecordSchema } from "../../../src/lib/errand/identity-record.js";
import { FrontlineReviewWorkError } from "../../../src/lib/store/kinds/review/stored-frontline.js";
import { runReviewRootRepair } from "../../../src/lib/store/review-root-repair.js";
import { reviewOutcomeKey } from "../../../src/lib/store/kinds/review/outcome/key.js";
import { bindNativeReviewOperationReference } from "../../../src/scripts/review-gate/core/review-operation-reference.js";
import { bindReviewSourceReference } from "../../../src/scripts/review-gate/core/review-source-reference.js";
import { composeReviewInFlightState, ReviewInFlightRecordSchema } from "../../../src/scripts/review-gate/core/in-flight-state-schema.js";
import { createReviewCompositionContext } from "../../../src/scripts/review-gate/runtime/composition-context.js";
import { createReviewCheckout } from "../../helpers/store/review-checkout.js";
import { createReviewHarness } from "../../helpers/store/review-harness.js";
import { reviewEvidenceFixture } from "../../fixtures/review-evidence.js";
import { seedNativeFrontlineOutcome } from "../../helpers/store/seed-review-outcome.js";
import { pendingFrontlineRun } from "../../fixtures/stored-frontline/operations.js";
import { frontlineSettlementCheckpoint } from "../../fixtures/stored-frontline/checkpoints.js";
import { RespondCommandError, respondToReviewCommand } from "../../../src/scripts/review-gate/runtime/respond-command.js";
import { dependencies as responseDependencies, fixture as responseFixture } from "../../fixtures/respond-command.js";
import { withReviewReport } from "../../fixtures/review-report-input.js";
import type { Store } from "../../../src/lib/store/contract.js";

const project = "123e4567-e89b-42d3-a456-426614174099";
const unitRemedy = "This unit has frontline review work, and this ARC version has no frontline lane. Finish the unit, through its merge, on an ARC version that has the lane.";
const errandRemedy = "This Errand has frontline review work, and this ARC version has no frontline lane. Finish the Errand, through its merge, on an ARC version that has the lane.";

async function fixture(vehicle: "unit" | "Errand") {
  const h = createReviewHarness();
  await h.seedProject(project);
  const errand = TransientIdentityRecordSchema.parse({ version: 3, kind: "errand", purpose: "errand", slug: "example",
    claimId: "1".repeat(32), intent: "Repair one issue", owner: "test-user", origin: "description", originEntry: null,
    branch: "fix/example", state: "open", savedHead: null, changeRequest: null,
    createdAt: "2026-10-19T12:00:00Z", updatedAt: "2026-10-19T12:00:00Z" });
  if (errand.kind !== "errand") throw new Error("Expected an Errand");
  const primary = vehicle === "Errand" ? await h.seedErrand(errand) : await h.seedMeta("example");
  return { ...await createReviewCheckout(h), primary };
}

async function invoke(command: typeof handleReviewRespond | typeof handleReviewReduce, h: Awaited<ReturnType<typeof fixture>>,
  request: unknown, store: Store = h.store) {
  const output: string[] = [];
  const exitCodes: number[] = [];
  await command("-", { resolveRoot: () => h.cwd, readText: async () => JSON.stringify(request),
    write: text => { output.push(text); }, setExitCode: code => { exitCodes.push(code); } },
    undefined, { store, exec: h.exec, projectId: h.projectId });
  return { result: JSON.parse(output.join("")) as unknown, exitCodes };
}

async function snapshot(h: Awaited<ReturnType<typeof fixture>>) {
  const files = await readdir(h.commonDir, { recursive: true, withFileTypes: true });
  return { manifest: await h.store.version(), files: await Promise.all(files.filter(file => file.isFile())
    .map(async file => [join(file.parentPath, file.name), await readFile(join(file.parentPath, file.name), "utf8")])) };
}

function reductionRequest(h: Awaited<ReturnType<typeof fixture>>, operationId: string) {
  return { schemaVersion: 1, operationId,
    operationRef: bindNativeReviewOperationReference({ repositoryId: project, workItem: h.primary.reference.owner, operationId }) };
}

function withOutcomeReadRefusal(store: Store, error: FrontlineReviewWorkError): Store {
  return new Proxy(store, { get(target, key) {
    if (key === "list") {
      const list: Store["list"] = async input => {
        if (input.kind === "review/outcome") throw error;
        return target.list(input);
      };
      return list;
    }
    const value: unknown = Reflect.get(target, key, target);
    return typeof value === "function" ? value.bind(target) : value;
  } });
}

it.each([["unit", unitRemedy], ["Errand", errandRemedy]] as const)(
  "keeps the reduction code and resolves the %s remedy after the invocation's store read refuses",
  async (vehicle, remedy) => {
    const h = await fixture(vehicle);
    try {
      const error = new FrontlineReviewWorkError();
      const store = withOutcomeReadRefusal(h.store, error);
      const response = await invoke(handleReviewReduce, h, reductionRequest(h, "saved-producer"), store);
      expect(response).toMatchObject({ result: { error: { code: "corrupt-state", message: error.message },
        remedy: { text: remedy } }, exitCodes: [1] });
    } finally { await h.cleanup(); }
  });

it("keeps a fully bound refusal from the stored result reader in the response JSON", async () => {
  const h = await fixture("Errand");
  try {
    const error = new FrontlineReviewWorkError("Errand");
    const store = withOutcomeReadRefusal(h.store, error);
    const source = { kind: "attested-local", receiptRef: bindReviewSourceReference({
      repositoryId: project, workItem: h.primary.reference.owner, operationId: "saved-producer",
      durableRef: frontlineSettlementCheckpoint.expected.compositionDigest, kind: "attested-local",
    }) };
    const response = await invoke(handleReviewRespond, h, withdrawal(source), store);
    expect(response).toMatchObject({ result: { error: { code: "invalid-input", message: error.message },
      remedy: { text: errandRemedy } }, exitCodes: [1] });
  } finally { await h.cleanup(); }
});

it("reports a frontline read refusal through the root repair result", async () => {
  const h = await fixture("Errand");
  try {
    const before = await h.store.version();
    const result = await runReviewRootRepair({ request: { schemaVersion: 1, operation: "preview",
      workItem: h.primary.reference.owner, producerId: "saved-producer" },
    store: withOutcomeReadRefusal(h.store, new FrontlineReviewWorkError()), now: () => "2026-10-20T12:00:00Z" });
    expect(result).toMatchObject({ status: "refused",
      refusal: { code: "record-malformed", class: "recoverable", remedy: { text: errandRemedy } } });
    expect(await h.store.version()).toEqual(before);
  } finally { await h.cleanup(); }
});

function withdrawal(source: unknown) {
  const digest = frontlineSettlementCheckpoint.expected.compositionDigest;
  return { schemaVersion: 1, source, conditionalNextPassWithdrawal: {
    conditionalPassAuthorizationId: digest, dispositionSetId: digest, withdrawnBy: "test-user",
  } };
}

function responseRequests(h: Awaited<ReturnType<typeof seedNativeFrontlineOutcome>>) {
  const { outcome } = h;
  const source = { kind: "frontline", outcomeRef: bindReviewSourceReference({
    repositoryId: project, workItem: h.primary.reference.owner, operationId: outcome.attemptId,
    durableRef: reviewOutcomeKey(outcome), kind: "frontline",
  }) };
  const { approval, dispositionSet, responsePolicyRequest } = reviewEvidenceFixture(outcome);
  const [finding] = outcome.findings;
  if (finding === undefined) throw new Error("Expected a finding");
  return {
    proposal: withReviewReport({ schemaVersion: 1, source, proposal: {
      proposedVerification: "full", severityGatingPolicy: { minorGating: "record-only" },
      findings: [{ findingId: finding.findingId, title: "Finding", issue: "Reported issue",
        rationale: "Source checked", recommendation: "Record the finding", openQuestions: [],
        sourceVerification: "verified", verifiedSeverity: "minor", disposition: "defer", verificationRefs: ["finding:1"] }],
    } }),
    withdrawal: withdrawal(source),
    approval: { schemaVersion: 1, source, policyRequest: responsePolicyRequest,
      dispositions: { schemaVersion: 2, semanticsVersion: "review-gate/v2", state: "approved", dispositionSet, approval } },
  };
}

it.each(["proposal", "withdrawal", "approval"] as const)(
  "refuses the frontline %s in the response JSON without writing", async kind => {
    const h = await seedNativeFrontlineOutcome();
    try {
      const before = await snapshot(h);
      const request = responseRequests(h)[kind];
      const result = await invoke(handleReviewRespond, h, request);
      expect(await snapshot(h)).toEqual(before);
      expect(result).toMatchObject({ result: { error: { code: "invalid-input", message: new FrontlineReviewWorkError().message },
        remedy: { text: unitRemedy } }, exitCodes: [1] });
    } finally { await h.cleanup(); }
  });

it("reports the shared Errand refusal at the response transport before dispatch", async () => {
  const h = await fixture("Errand");
  try {
    const source = { kind: "frontline", outcomeRef: bindReviewSourceReference({
      repositoryId: project, workItem: h.primary.reference.owner,
      operationId: "saved-producer", durableRef: "saved-outcome", kind: "frontline",
    }) };
    const output: string[] = [];
    const exitCodes: number[] = [];
    await handleReviewRespond("-", {
      resolveRoot: () => h.cwd,
      readText: async () => JSON.stringify(withdrawal(source)),
      write: text => { output.push(text); },
      setExitCode: code => { exitCodes.push(code); },
      respond: async () => { throw new Error("Request reached response execution"); },
    }, undefined, { store: h.store, exec: h.exec, projectId: h.projectId });
    expect(JSON.parse(output.join(""))).toMatchObject({
      error: { message: new FrontlineReviewWorkError().message }, remedy: { text: errandRemedy },
    });
    expect(exitCodes).toEqual([1]);
  } finally { await h.cleanup(); }
});

it("raises the shared error for a frontline source at the response runtime", async () => {
  const outcomeRef = bindReviewSourceReference({
    operationId: "saved-producer", durableRef: "saved-outcome", kind: "frontline",
  });
  await expect(respondToReviewCommand(withdrawal({ kind: "frontline", outcomeRef }),
    responseDependencies(responseFixture()))).rejects.toBeInstanceOf(FrontlineReviewWorkError);
});

it("keeps the runtime reference error for a malformed frontline source", async () => {
  await expect(respondToReviewCommand(withdrawal({ kind: "frontline", outcomeRef: "malformed" }),
    responseDependencies(responseFixture()))).rejects.toBeInstanceOf(RespondCommandError);
});

it("keeps the reference error for a nonempty malformed frontline source at the response handler", async () => {
  const h = await fixture("unit");
  try {
    const response = await invoke(handleReviewRespond, h, withdrawal({ kind: "frontline", outcomeRef: "malformed" }));
    expect(response).toMatchObject({ result: { error: { code: "invalid-input", message: expect.stringContaining("review source reference kind mismatch") } },
      exitCodes: [1] });
  } finally { await h.cleanup(); }
});

it("refuses a pending frontline run in the reduction JSON without writing", async () => {
  const h = await fixture("unit");
  try {
    const workItem = h.primary.reference.owner;
    const retained = ReviewInFlightRecordSchema.parse(JSON.parse(pendingFrontlineRun.bytes));
    const { family } = createReviewCompositionContext({ cwd: h.cwd, exec: h.exec, store: h.store, workItem });
    await family.ports.inFlight.publishOperation(composeReviewInFlightState({ ...retained.state, workItem }), 0);
    const before = await snapshot(h);
    const result = await invoke(handleReviewReduce, h, reductionRequest(h, retained.operationId));
    expect(await snapshot(h)).toEqual(before);
    expect(result).toMatchObject({ result: { error: { code: "corrupt-state" },
      remedy: { text: unitRemedy } }, exitCodes: [1] });
  } finally { await h.cleanup(); }
});

it("refuses an ended native frontline outcome in the reduction JSON without writing", async () => {
  const h = await seedNativeFrontlineOutcome("clean");
  try {
    const before = await snapshot(h);
    const result = await invoke(handleReviewReduce, h, reductionRequest(h, h.outcome.attemptId));
    expect(await snapshot(h)).toEqual(before);
    expect(result).toMatchObject({ result: { error: { code: "corrupt-state" },
      remedy: { text: unitRemedy } }, exitCodes: [1] });
  } finally { await h.cleanup(); }
});

it.each([
  { name: "response", command: handleReviewRespond, request: withdrawal({ kind: "frontline", outcomeRef: "" }) },
  { name: "reduction", command: handleReviewReduce, request: { schemaVersion: 1, operationId: "" } },
])("keeps ordinary validation for a malformed $name input", async ({ command, request }) => {
  const h = await fixture("unit");
  try {
    const response = await invoke(command, h, request);
    expect(response).toMatchObject({ result: { error: { code: "invalid-input" } }, exitCodes: [1] });
    expect(response.result).not.toHaveProperty("remedy");
  } finally { await h.cleanup(); }
});
