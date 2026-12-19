/** native respond selects the singleton that owns a portable source from an unbound checkout */
import { expect, it, onTestFinished } from "vitest";
import { createReviewHarness } from "../../../../helpers/store/review-harness.js";
import { createReviewCheckout } from "../../../../helpers/store/review-checkout.js";
import { seedLocalReviewLaunch } from "../../../../helpers/store/review-launch.js";
import { bindNativeReviewPorts } from "../../../../helpers/store/native-review-ports.js";
import { scriptRawGitExec } from "../../../../helpers/git-exec-fake.js";
import { createLocalReviewPreparationFixture } from "../../../../fixtures/local-review-preparation.js";
import { storedLocalProducer } from "../../../../fixtures/stored-local-producer.js";
import { withReviewReport } from "../../../../fixtures/review-report-input.js";
import { RepositoryGitCommonStatePublisher } from "../../../../../src/lib/git-common-state.js";
import { bindReviewSourceReference } from "../../../../../src/scripts/review-gate/core/review-source-reference.js";
import { StoredReviewResultReader } from "../../../../../src/scripts/review-gate/hosts/local/stored-result-reader.js";
import { resolveReviewSourceInvocation } from "../../../../../src/scripts/review-gate/runtime/source-invocation.js";
import { createRespondDependencies } from "../../../../../src/scripts/review-gate/runtime/respond-composition.js";
import { respondToReviewCommand } from "../../../../../src/scripts/review-gate/runtime/respond-command.js";

it("responds natively to a singleton source from a checkout naming no work item", async () => {
  const projectId = "123e4567-e89b-42d3-a456-426614174099";
  const h = createReviewHarness();
  await h.seedProject(projectId);
  const primary = await h.seedMeta("example"), owner = primary.reference.owner;
  if (owner.type !== "work-item" || owner.uid === undefined) throw new Error("Expected a design-unit generation");
  const checkout = await createReviewCheckout(h);
  onTestFinished(checkout.cleanup);
  const storeOptions = { store: h.store, owner };
  const publisher = new RepositoryGitCommonStatePublisher(checkout.exec, checkout.cwd);
  const ports = bindNativeReviewPorts({ ...storeOptions, publisher, projectId: h.projectId });
  const head = createLocalReviewPreparationFixture().changeSetTarget.headSha;
  const fixture = storedLocalProducer({ repositoryId: projectId, publisher, operations: ports.inFlight,
    lineage: { kind: "head-bound", vehicleKind: "singleton", vehicleIdentity: owner.uid, headSha: head },
    vehicle: { kind: "work-unit", identity: "example" } });
  const state = await fixture.prepare();
  await fixture.conclude(state);
  const outcome = await ports.outcomes.read(state.operationId);
  if (outcome === null) throw new Error("Expected stored local result");
  await seedLocalReviewLaunch(h.store, owner, outcome.value);
  const producer = await new StoredReviewResultReader({ ...ports, readProjectId: h.projectId }).readResult(state.operationId);
  if (producer.kind !== "attested-local") throw new Error("Expected a local producer");
  const receiptRef = bindReviewSourceReference({ kind: "attested-local", repositoryId: projectId, workItem: owner,
    operationId: producer.producerId, durableRef: producer.receiptRef });
  const source = { kind: "attested-local" as const, receiptRef };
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
