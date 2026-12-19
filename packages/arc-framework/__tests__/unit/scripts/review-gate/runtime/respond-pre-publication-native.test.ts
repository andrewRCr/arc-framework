/** response source references select portable producer outcomes for a stored singleton review */
import { expect, it, onTestFinished } from "vitest";
import { storedSingletonApproval } from "../../../../fixtures/review-family-access.js";
import { seedLocalReviewLaunch } from "../../../../helpers/store/review-launch.js";
import { createReviewCheckout } from "../../../../helpers/store/review-checkout.js";
import { withReviewReport } from "../../../../fixtures/review-report-input.js";
import { canonicalDigest } from "../../../../../src/lib/kernel/index.js";
import { createReviewCompositionContext } from "../../../../../src/scripts/review-gate/runtime/composition-context.js";
import { createRepositoryReviewResultReader } from "../../../../../src/scripts/review-gate/hosts/local/review-result-reader-composition.js";
import { projectPendingResponseSource } from "../../../../../src/scripts/review-gate/policy/pre-publication-request.js";
import { createRespondDependencies } from "../../../../../src/scripts/review-gate/runtime/respond-composition.js";
import { respondToReviewCommand } from "../../../../../src/scripts/review-gate/runtime/respond-command.js";
import { parseReviewSourceReference } from "../../../../../src/scripts/review-gate/core/review-source-reference.js";
import { reviewOutcomeKey } from "../../../../../src/lib/store/kinds/review/outcome/key.js";
import { createReviewOutcomePort } from "../../../../../src/lib/store/kinds/review/outcome/access.js";
import { scriptRawGitExec } from "../../../../helpers/git-exec-fake.js";

it("responds to the stored local outcome named by a singleton response source", async () => {
  const { harness, owner, producer } = await storedSingletonApproval();
  const producerId = producer.producerId;
  const checkout = await createReviewCheckout(harness);
  onTestFinished(checkout.cleanup);
  const invocation = { cwd: checkout.cwd, exec: checkout.exec, store: harness.store, workItem: owner };
  const context = createReviewCompositionContext(invocation);
  const result = await createRepositoryReviewResultReader(context.publisher, invocation).readResult(producerId);
  if (result.kind !== "attested-local") throw new Error("Expected the stored local producer");
  const outcome = await createReviewOutcomePort(harness.store, owner).read(producerId);
  if (outcome === null || outcome.value.local === undefined) throw new Error("Expected portable local facts");
  await seedLocalReviewLaunch(harness.store, owner, outcome.value);
  expect(result.localSourceRef).toBe(outcome.value.local.sourceDigest);
  const record = await context.family.ports.dispositions.readDispositionRecord(producerId);
  expect(record?.source).toHaveProperty("localSourceRef", outcome.value.local.sourceDigest);
  const responseSource = projectPendingResponseSource(result, "incomplete", false);
  if (responseSource?.kind !== "attested-local") throw new Error("Expected a local response route");
  expect(parseReviewSourceReference(responseSource.receiptRef, "attested-local", true)).toMatchObject({
    workItem: owner, operationId: producerId, durableRef: reviewOutcomeKey(outcome.value) });
  const dependencies = createRespondDependencies({ ...invocation, rawGit: scriptRawGitExec([]).exec });
  const response = await respondToReviewCommand(withReviewReport({ schemaVersion: 1, source: responseSource,
    proposal: { proposedVerification: "full", severityGatingPolicy: { minorGating: "record-only" },
      findings: result.findings.map(finding => ({ findingId: finding.findingId, sourceVerification: "verified",
        verificationRefs: [finding.evidenceUrlOrId], verifiedSeverity: finding.severity, disposition: "defer",
        title: "Known limitation", issue: "The reported behavior remains visible.", rationale: "Defer this bounded repair.",
        recommendation: "Track the deferred repair.", openQuestions: [] })) } }), {
    ...dependencies, confirmTarget: async () => ({ state: "current", target: result.target }),
    resolveLocalActors: async () => ({ approverIdentity: result.request.authorIdentity, proposerIdentity: "arc-cli/0.1.0" }),
  });
  expect(response).toMatchObject({ state: "awaiting-approval", payload: { operationId: producerId,
    proposal: { dispositionSet: { producerId, findings: [{ findingId: result.findings[0]?.findingId }] } } } });
  expect(await context.publisher.list({ root: "review-gate", namespace: "operations" })).toEqual([]);
  expect(canonicalDigest(result.target)).toBe(canonicalDigest(outcome.value.target));
});
