/** Native respond accepts the response source a stored boundary carries, from a checkout naming no work item. */
import { expect, it, onTestFinished } from "vitest";
import { createReviewHarness } from "../../../../helpers/store/review-harness.js";
import { createReviewCheckout } from "../../../../helpers/store/review-checkout.js";
import { bindNativeReviewPorts } from "../../../../helpers/store/native-review-ports.js";
import { scriptRawGitExec } from "../../../../helpers/git-exec-fake.js";
import { storedLocalProducer } from "../../../../fixtures/stored-local-producer.js";
import { boundaryV2Fixture } from "../../../../fixtures/review-boundary.js";
import { candidateFixture } from "../../../../helpers/store/tracked-write-fixture.js";
import { withReviewReport } from "../../../../fixtures/review-report-input.js";
import { RepositoryGitCommonStatePublisher } from "../../../../../src/lib/git-common-state.js";
import { writeCandidateRecord } from "../../../../../src/lib/store/kinds/review/candidate/access.js";
import { readSubmissionBoundary, writeSubmissionBoundary } from "../../../../../src/lib/store/kinds/review/integration-boundary/access.js";
import { bindReviewSourceReference } from "../../../../../src/scripts/review-gate/core/review-source-reference.js";
import { StoredReviewResultReader } from "../../../../../src/scripts/review-gate/hosts/local/stored-result-reader.js";
import { encodePrePublicationReplayV2 } from "../../../../../src/scripts/review-gate/policy/pre-publication-replay.js";
import { IntegrationBoundaryLocusV2Schema } from "../../../../../src/lib/store/kinds/review/integration-boundary/schema.js";
import { resolveReviewSourceInvocation } from "../../../../../src/scripts/review-gate/runtime/source-invocation.js";
import { createRespondDependencies } from "../../../../../src/scripts/review-gate/runtime/respond-composition.js";
import { respondToReviewCommand } from "../../../../../src/scripts/review-gate/runtime/respond-command.js";

it("responds natively to the local source named by a stored pre-publication action", async () => {
  const projectId = "123e4567-e89b-42d3-a456-426614174099";
  const h = createReviewHarness();
  await h.seedProject(projectId);
  const candidate = candidateFixture(), { candidateId } = candidate.attestation;
  const primary = await h.seedMeta("example"), owner = primary.reference.owner;
  const checkout = await createReviewCheckout(h);
  onTestFinished(checkout.cleanup);
  const storeOptions = { store: h.store, owner };
  await writeCandidateRecord(checkout.cwd, "example", candidate, null, storeOptions);
  const publisher = new RepositoryGitCommonStatePublisher(checkout.exec, checkout.cwd);
  const ports = bindNativeReviewPorts({ ...storeOptions, publisher, projectId: h.projectId });
  const fixture = storedLocalProducer({ repositoryId: projectId, publisher, operations: ports.inFlight,
    lineage: { kind: "candidate", candidateId }, vehicle: { kind: "work-unit", identity: "example" } });
  const state = await fixture.prepare();
  await fixture.conclude(state);
  const producer = await new StoredReviewResultReader({ ...ports, readProjectId: h.projectId }).readResult(state.operationId);
  if (producer.kind !== "attested-local") throw new Error("Expected a local producer");
  const candidateSubjectDigest = candidate.subject.subjectDigest;
  const token = encodePrePublicationReplayV2({ candidateId, candidateSubjectDigest });
  const receiptRef = bindReviewSourceReference({ kind: "attested-local", repositoryId: projectId, workItem: owner,
    operationId: producer.producerId, durableRef: producer.receiptRef });
  const boundary = IntegrationBoundaryLocusV2Schema.parse({ ...boundaryV2Fixture("candidate-fix-pending"),
    candidateId, candidateSubjectDigest, nextAction: { kind: "continue-pre-publication-review", command: "arc review respond -",
      interactionText: "Respond.", responseOperationId: producer.producerId, responseSource: { kind: "attested-local", receiptRef },
      resumeCommand: `arc review pre-publication example --resume ${token}` } });
  await writeSubmissionBoundary(checkout.cwd, boundary, null, storeOptions);

  const action = (await readSubmissionBoundary(checkout.cwd, "example", storeOptions))?.nextAction;
  if (action?.kind !== "continue-pre-publication-review" || action.responseSource?.kind !== "attested-local") {
    throw new Error("Expected a stored local response");
  }
  expect(action).toMatchObject({ responseOperationId: producer.producerId, responseSource: { receiptRef } });
  const source = action.responseSource;
  const selected = await resolveReviewSourceInvocation({ cwd: checkout.cwd, exec: checkout.exec, store: h.store,
    projectId: h.projectId }, source.receiptRef, "attested-local");
  expect(selected.invocation.workItem).toEqual(owner);
  const response = await respondToReviewCommand(withReviewReport({ schemaVersion: 1, source,
    proposal: { proposedVerification: "full", severityGatingPolicy: { minorGating: "record-only" },
      findings: producer.findings.map(finding => ({ findingId: finding.findingId, sourceVerification: "verified",
        verificationRefs: [finding.evidenceUrlOrId], verifiedSeverity: finding.severity, disposition: "defer",
        title: "Known limitation", issue: "The reported behavior remains.", rationale: "Defer this bounded repair.",
        recommendation: "Track the deferred repair.", openQuestions: [] })) } }), {
    ...createRespondDependencies({ ...selected.invocation, rawGit: scriptRawGitExec([]).exec }),
    confirmTarget: async () => ({ state: "current", target: producer.target }),
    resolveLocalActors: async () => ({ approverIdentity: producer.request.authorIdentity, proposerIdentity: "arc-cli/0.1.0" }),
  });
  expect(response).toMatchObject({ state: "awaiting-approval", payload: { operationId: producer.producerId,
    proposal: { dispositionSet: { producerId: producer.producerId } } } });
});
